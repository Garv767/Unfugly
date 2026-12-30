import { FEATURE_FLAGS } from '@/utils/featureFlags';

/**
 * staffFinder.ts
 * Utility to convert raw faculty names into normalized SRM Staff Finder URLs.
 * Works seamlessly with the Unfugly companion Chrome extension (staffFinderAssistant.js)
 * to automatically search and display cabin number, email, phone, and department.
 */

export function formatFacultyName(facultyName: string | null | undefined): string {
  if (!facultyName) return '';
  return facultyName
    .replace(/\s*[\(\[]\s*\d*[\)\]]?.*$/, '')
    .replace(/\s*-\s*\d+.*$/, '')
    .replace(/\s+\d{4,}.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function convertFacultyNameToUrl(facultyName: string | null | undefined): string | null {
  if (!FEATURE_FLAGS.staffFinderWebapp) return null;
  if (!facultyName) return null;
  const trimmed = facultyName.trim();
  if (
    !trimmed || 
    trimmed === 'N/A' || 
    trimmed === 'TBA' || 
    trimmed === '—' || 
    trimmed === '-' || 
    trimmed.toLowerCase() === 'to be alloted' ||
    trimmed.toLowerCase() === 'to be allotted' ||
    trimmed.toLowerCase() === 'staff'
  ) {
    return null;
  }

  // 1. Remove trailing IDs and brackets (e.g. "Name [ 102991 ]", "Name (12345)", or "Name - 103241")
  let cleaned = formatFacultyName(trimmed);

  // 2. Separate glued camelCase names (e.g. "Manoj KumarRana" -> "Manoj Kumar Rana")
  cleaned = cleaned.replace(/([a-z])([A-Z])/g, '$1 $2');

  // 3. Remove common honorifics/titles at the beginning (case-insensitive)
  cleaned = cleaned.replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '').trim();

  if (!cleaned) return null;

  return `https://www.srmist.edu.in/staff-finder/?unfugly_faculty=${encodeURIComponent(cleaned)}`;
}
