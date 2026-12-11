/**
 * Lightweight RFC-4180 compliant CSV parser for bulk student uploads.
 */
export function parseCsvText(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let currentField = '';
  let currentRow: string[] = [];
  let inQuotes = false;

  const cleanText = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (ch === '\n') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = cols[idx] ?? '';
    });
    return obj;
  });
}

export const SAMPLE_STUDENT_CSV = `roll_number,full_name,email,branch,semester,enrollment_year,cgpa,attendance_pct,fee_status,status
AIT-2026-99001,Maya Lin,maya.lin.99001@aether.edu,Computer Science,1,2026,3.90,98.0,paid,active
AIT-2026-99002,Karan Verma,karan.verma.99002@aether.edu,Artificial Intelligence,1,2026,3.75,92.5,paid,active
AIT-2026-99003,Nadia Moreau,nadia.moreau.99003@aether.edu,Robotics,3,2025,3.82,95.0,partial,active`;
