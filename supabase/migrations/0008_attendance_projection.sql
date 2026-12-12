-- 0008_attendance_projection.sql
-- Per-course attendance projection & 75% recovery calculator (SECURITY INVOKER, STABLE).

CREATE OR REPLACE FUNCTION public.attendance_projection(p_student_id UUID DEFAULT NULL)
RETURNS TABLE (
  course_id UUID,
  course_code TEXT,
  course_title TEXT,
  classes_held INT,
  classes_attended INT,
  current_pct NUMERIC(5,2),
  classes_remaining INT,
  classes_needed INT,
  can_miss INT,
  projected_pct_at_current_rate NUMERIC(5,2),
  projected_cross_date DATE,
  risk_level TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  -- Attendance policy numerator (3) and denominator (4) for exact 75% integer arithmetic
  c_target_num        CONSTANT INT := 3;
  c_target_den        CONSTANT INT := 4;
  -- Percentage threshold for the minimum attendance requirement (75.00%)
  c_target_pct        CONSTANT NUMERIC := 75.00;
  -- Percentage threshold below which a student enters the 'watch' band (80.00%)
  c_watch_pct         CONSTANT NUMERIC := 80.00;
  -- Fraction (85/100) of remaining classes needed at or above which risk escalates to 'at_risk'
  c_at_risk_rem_num   CONSTANT INT := 85;
  c_at_risk_rem_den   CONSTANT INT := 100;
  -- Maximum remaining missable classes allowed before flagging 'watch'
  c_watch_miss_max    CONSTANT INT := 2;
  -- Trailing window (days) used to estimate the student's recent attendance rate
  c_rate_window_days  CONSTANT INT := 28;

  v_target_student_id UUID;
  v_rec               RECORD;
  v_held              INT;
  v_att               INT;
  v_recent_held       INT;
  v_recent_att        INT;
  v_future_dates      DATE[];
  v_rem               INT;
  v_needed            INT;
  v_miss              INT;
  v_curr_pct          NUMERIC(5,2);
  v_rate              NUMERIC;
  v_proj_pct          NUMERIC(5,2);
  v_cross_date        DATE;
  v_risk              TEXT;
  v_k                 INT;
BEGIN
  IF p_student_id IS NULL THEN
    SELECT s.id
    INTO v_target_student_id
    FROM public.students s
    WHERE s.user_id = (SELECT auth.uid())
    LIMIT 1;
  ELSE
    v_target_student_id := p_student_id;
  END IF;

  IF v_target_student_id IS NULL THEN
    RETURN;
  END IF;

  FOR v_rec IN
    SELECT
      e.college_id,
      c.id AS crs_id,
      c.code AS crs_code,
      c.title AS crs_title,
      col.term_end
    FROM public.enrollments e
    JOIN public.students s ON s.id = e.student_id
    JOIN public.courses c ON c.id = e.course_id
    JOIN public.colleges col ON col.id = e.college_id
    WHERE s.id = v_target_student_id
    ORDER BY c.code ASC
  LOOP
    -- Held = present + absent + late (excused excluded from both held and attended)
    -- Attended = present + late
    SELECT
      COALESCE(COUNT(*) FILTER (WHERE al.status <> 'excused'), 0)::int,
      COALESCE(COUNT(*) FILTER (WHERE al.status IN ('present', 'late')), 0)::int,
      COALESCE(COUNT(*) FILTER (
        WHERE al.status <> 'excused'
          AND al.session_date >= (CURRENT_DATE - c_rate_window_days)
          AND al.session_date <= CURRENT_DATE
      ), 0)::int,
      COALESCE(COUNT(*) FILTER (
        WHERE al.status IN ('present', 'late')
          AND al.session_date >= (CURRENT_DATE - c_rate_window_days)
          AND al.session_date <= CURRENT_DATE
      ), 0)::int
    INTO v_held, v_att, v_recent_held, v_recent_att
    FROM public.attendance_logs al
    WHERE al.college_id = v_rec.college_id
      AND al.course_id = v_rec.crs_id
      AND al.student_id = v_target_student_id
      AND al.session_date <= CURRENT_DATE;

    -- Future timetable occurrences from tomorrow through term_end
    IF v_rec.term_end IS NOT NULL AND v_rec.term_end >= (CURRENT_DATE + 1) THEN
      SELECT COALESCE(array_agg(d::date ORDER BY d::date ASC, ts.start_time ASC), ARRAY[]::DATE[])
      INTO v_future_dates
      FROM generate_series((CURRENT_DATE + 1)::timestamp, v_rec.term_end::timestamp, interval '1 day') AS d
      JOIN public.timetable_slots ts
        ON ts.college_id = v_rec.college_id
       AND ts.course_id = v_rec.crs_id
       AND ts.day_of_week = EXTRACT(ISODOW FROM d)::int;
    ELSE
      v_future_dates := ARRAY[]::DATE[];
    END IF;

    v_rem := COALESCE(array_length(v_future_dates, 1), 0);

    -- Current percentage (safe for H = 0)
    IF v_held = 0 THEN
      v_curr_pct := 100.00;
    ELSE
      v_curr_pct := ROUND((v_att::numeric * 100.0) / v_held, 2);
    END IF;

    -- Exact integer arithmetic: ceil(3*(H+R)/4) - A = ((3*(H+R)+3)/4) - A
    v_needed := GREATEST(0, ((c_target_num * (v_held + v_rem) + (c_target_den - 1)) / c_target_den) - v_att);
    v_miss := v_rem - v_needed;

    -- Trailing 28-day rate (fallback to overall rate if no recent classes; 1.0 if H = 0)
    IF v_recent_held > 0 THEN
      v_rate := v_recent_att::numeric / v_recent_held::numeric;
    ELSIF v_held > 0 THEN
      v_rate := v_att::numeric / v_held::numeric;
    ELSE
      v_rate := 1.0;
    END IF;

    -- Projected end-of-term percentage (safe for H + R = 0)
    IF (v_held + v_rem) = 0 THEN
      v_proj_pct := 100.00;
    ELSE
      v_proj_pct := ROUND(((v_att::numeric + (v_rem::numeric * v_rate)) * 100.0) / (v_held + v_rem), 2);
    END IF;

    -- First future class date on which running percentage drops below 75%
    v_cross_date := NULL;
    IF (v_held = 0 OR v_curr_pct >= c_target_pct) AND v_rem > 0 AND (v_rate * c_target_den) < c_target_num THEN
      FOR v_k IN 1..v_rem LOOP
        IF ((v_att::numeric + (v_k::numeric * v_rate)) * c_target_den) < (c_target_num * (v_held + v_k)) THEN
          v_cross_date := v_future_dates[v_k];
          EXIT;
        END IF;
      END LOOP;
    END IF;

    -- Risk band classification
    IF v_needed > v_rem THEN
      v_risk := 'cannot_recover';
    ELSIF (v_held > 0 AND v_curr_pct < c_target_pct)
       OR (v_rem > 0 AND (v_needed * c_at_risk_rem_den) >= (c_at_risk_rem_num * v_rem)) THEN
      v_risk := 'at_risk';
    ELSIF (v_held > 0 AND v_curr_pct < c_watch_pct)
       OR (v_rem > 0 AND v_miss <= c_watch_miss_max) THEN
      v_risk := 'watch';
    ELSE
      v_risk := 'safe';
    END IF;

    course_id := v_rec.crs_id;
    course_code := v_rec.crs_code;
    course_title := v_rec.crs_title;
    classes_held := v_held;
    classes_attended := v_att;
    current_pct := v_curr_pct;
    classes_remaining := v_rem;
    classes_needed := v_needed;
    can_miss := v_miss;
    projected_pct_at_current_rate := v_proj_pct;
    projected_cross_date := v_cross_date;
    risk_level := v_risk;
    RETURN NEXT;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION public.attendance_projection(UUID) TO authenticated;
