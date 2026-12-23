const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a value is a real calendar date formatted as YYYY-MM-DD.
 */
function isValidDateString(value) {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Converts a YYYY-MM-DD string into a UTC-midnight Date for Prisma @db.Date fields.
 */
function toDbDate(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Converts a Prisma Date (or ISO string) into a YYYY-MM-DD string using UTC components.
 */
function fromDbDate(date) {
  if (!date) return null;
  if (typeof date === 'string') {
    return date.slice(0, 10);
  }
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Compares two YYYY-MM-DD strings lexicographically.
 * Returns -1 if a < b, 1 if a > b, 0 if equal.
 */
function compareDates(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

module.exports = {
  isValidDateString,
  toDbDate,
  fromDbDate,
  compareDates,
};
