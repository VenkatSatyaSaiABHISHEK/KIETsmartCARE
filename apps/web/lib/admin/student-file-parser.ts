import * as XLSX from "xlsx";

export interface ParsedStudentRow {
  roll_number: string;
  name: string;
  phone: string;
  gender: string;
  email: string;
  room_number: string;
  residence_type: "Hosteler" | "Day Scholar";
  year: number;
  branch: string;
}

export interface ParseResult {
  valid: ParsedStudentRow[];
  invalid: { row: number; raw: Record<string, any>; reason: string }[];
}

/**
 * Normalizes roll number:
 * - Exactly 10 alphanumeric characters
 * - Converts all letters to UPPERCASE (e.g., '24ab012019' -> '24AB012019')
 */
export function normalizeRollNumber(raw: string): string | null {
  if (!raw) return null;
  // Remove whitespace
  const clean = raw.trim().toUpperCase();
  // Must be exactly 10 alphanumeric characters
  const isValid = /^[A-Z0-9]{10}$/.test(clean);
  return isValid ? clean : null;
}

/**
 * Normalizes phone number to 10 digits
 */
export function normalizePhone(raw: string): string | null {
  if (!raw) return null;
  const digits = raw.toString().replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return null;
}

/**
 * Parses raw JSON rows from Excel / CSV / PDF into structured student records
 */
export function validateAndNormalizeStudentRows(rawRows: Record<string, any>[]): ParseResult {
  const valid: ParsedStudentRow[] = [];
  const invalid: { row: number; raw: Record<string, any>; reason: string }[] = [];
  const seenRolls = new Set<string>();

  rawRows.forEach((row, idx) => {
    const rowNum = idx + 2; // considering 1-based index with header at row 1

    // Extract fields with case-insensitive key lookup
    const findVal = (keys: string[]): string => {
      for (const k of Object.keys(row)) {
        const cleanK = k.toLowerCase().replace(/[^a-z0-9]/g, "");
        for (const target of keys) {
          if (cleanK === target.toLowerCase().replace(/[^a-z0-9]/g, "") || cleanK.includes(target)) {
            return String(row[k] || "").trim();
          }
        }
      }
      return "";
    };

    const rawRoll = findVal(["roll", "rollnumber", "rollno", "studentid", "id"]);
    const rawName = findVal(["name", "studentname", "fullname"]);
    const rawPhone = findVal(["phone", "mobile", "contact", "phonenumber", "studentphone"]);
    const rawGender = findVal(["gender", "sex"]);
    const rawEmail = findVal(["email", "emailid", "mail", "studentemail"]);
    const rawRoom = findVal(["room", "roomno", "roomnumber", "hostelroom"]);
    const rawResidence = findVal(["residence", "residencetype", "hostel", "hosteler", "dayscholar", "type"]);
    const rawYear = findVal(["year", "academicyear", "currentyear", "class"]);
    const rawBranch = findVal(["branch", "department", "dept", "course"]);

    // 1. Validate Roll Number (exactly 10 chars, uppercase)
    const roll_number = normalizeRollNumber(rawRoll);
    if (!roll_number) {
      invalid.push({
        row: rowNum,
        raw: row,
        reason: `Roll number "${rawRoll}" is invalid. It must be exactly 10 alphanumeric characters (uppercase).`,
      });
      return;
    }

    if (seenRolls.has(roll_number)) {
      invalid.push({
        row: rowNum,
        raw: row,
        reason: `Duplicate roll number "${roll_number}" found in file.`,
      });
      return;
    }
    seenRolls.add(roll_number);

    // 2. Validate Name
    if (!rawName || rawName.length < 2) {
      invalid.push({
        row: rowNum,
        raw: row,
        reason: `Student name is missing or too short.`,
      });
      return;
    }

    // 3. Phone Number (optional — allow empty so admin can edit later; validate only if provided)
    const phone = rawPhone ? normalizePhone(rawPhone) || "" : "";

    // 3b. Gender (optional)
    const gLower = rawGender.toLowerCase();
    const gender = gLower.startsWith("m")
      ? "Male"
      : gLower.startsWith("f")
      ? "Female"
      : gLower.startsWith("o")
      ? "Other"
      : rawGender;

    // 3c. Email ID (optional)
    const email = rawEmail ? rawEmail.trim().toLowerCase() : "";

    // 4. Validate Year
    let year = parseInt(rawYear, 10);
    if (isNaN(year) || year < 1 || year > 4) {
      year = 1; // Default to 1st year if empty or unparseable
    }

    // 5. Residence Type & Room Number (allow empty Room Number)
    let residence_type: "Hosteler" | "Day Scholar" = "Hosteler";
    if (!rawResidence || /day/i.test(rawResidence) || /scholar/i.test(rawResidence)) {
      if (!rawRoom || rawRoom === "-" || rawRoom.toLowerCase() === "na") {
        residence_type = "Day Scholar";
      }
    }
    const room_number =
      residence_type === "Hosteler" ? (rawRoom && rawRoom !== "-" ? rawRoom : "") : "-";

    // 6. Branch (allow empty so it can be edited later)
    const branch = rawBranch ? rawBranch.toUpperCase() : "";

    valid.push({
      roll_number,
      name: rawName,
      phone,
      gender,
      email,
      room_number,
      residence_type,
      year,
      branch,
    });
  });

  return { valid, invalid };
}

/**
 * Generate a ready-to-use 10-student Excel buffer template
 */
export function generateSampleExcelBuffer(): Buffer {
  const sampleData = [
    {
      "Roll Number (10 Chars)": "24AB012001",
      "Student Name": "Aarav Sharma",
      "Branch": "CSE",
      "Year": 1,
      "Residence Type": "Hosteler",
      "Room Number": "B-214",
      "Phone Number": "9876500001",
      "Gender": "Male",
      "Email ID": "24ab012001@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012002",
      "Student Name": "Sneha Patel",
      "Branch": "ECE",
      "Year": 1,
      "Residence Type": "Hosteler",
      "Room Number": "G-102",
      "Phone Number": "9876500002",
      "Gender": "Female",
      "Email ID": "24ab012002@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012003",
      "Student Name": "Rohan Verma",
      "Branch": "IT",
      "Year": 1,
      "Residence Type": "Day Scholar",
      "Room Number": "-",
      "Phone Number": "9876500003",
      "Gender": "Male",
      "Email ID": "24ab012003@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012004",
      "Student Name": "Priya Nair",
      "Branch": "CSE",
      "Year": 2,
      "Residence Type": "Hosteler",
      "Room Number": "G-205",
      "Phone Number": "9876500004",
      "Gender": "Female",
      "Email ID": "24ab012004@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012005",
      "Student Name": "Kabir Singh",
      "Branch": "ME",
      "Year": 2,
      "Residence Type": "Hosteler",
      "Room Number": "B-301",
      "Phone Number": "9876500005",
      "Gender": "Male",
      "Email ID": "24ab012005@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012006",
      "Student Name": "Ananya Reddy",
      "Branch": "CSE",
      "Year": 2,
      "Residence Type": "Day Scholar",
      "Room Number": "-",
      "Phone Number": "9876500006",
      "Gender": "Female",
      "Email ID": "24ab012006@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012007",
      "Student Name": "Manish Tyagi",
      "Branch": "EE",
      "Year": 3,
      "Residence Type": "Hosteler",
      "Room Number": "B-110",
      "Phone Number": "9876500007",
      "Gender": "Male",
      "Email ID": "24ab012007@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012008",
      "Student Name": "Rahul Gupta",
      "Branch": "IT",
      "Year": 3,
      "Residence Type": "Day Scholar",
      "Room Number": "-",
      "Phone Number": "9876500008",
      "Gender": "Male",
      "Email ID": "24ab012008@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012009",
      "Student Name": "Pooja Mishra",
      "Branch": "CSE",
      "Year": 4,
      "Residence Type": "Hosteler",
      "Room Number": "G-312",
      "Phone Number": "9876500009",
      "Gender": "Female",
      "Email ID": "24ab012009@kiet.edu",
    },
    {
      "Roll Number (10 Chars)": "24AB012010",
      "Student Name": "Vikram Malhotra",
      "Branch": "ECE",
      "Year": 4,
      "Residence Type": "Hosteler",
      "Room Number": "B-408",
      "Phone Number": "9876500010",
      "Gender": "Male",
      "Email ID": "24ab012010@kiet.edu",
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "KIET_Students");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

