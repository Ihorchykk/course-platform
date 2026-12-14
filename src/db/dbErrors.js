// Відображення помилок обмежень SQLite на помилки предметної області
import { ValidationError, ConflictError } from "../utils/errors.js";

export function mapDbError(err) {
  const message = String(err?.message ?? "");
  switch (err?.code) {
    case "SQLITE_CONSTRAINT_UNIQUE": {
      if (message.includes("enrollments.studentId")) {
        return new ValidationError(["студент уже записаний на цей курс"]);
      }
      // унікальний індекс ux_<таблиця>_<поле> або стовпець <таблиця>.<поле>
      const field = message.match(/ux_[a-z]+_(\w+)/)?.[1]
        ?? message.match(/\.(\w+)$/)?.[1];
      return new ValidationError([`${field ?? "значення"}: значення вже існує`]);
    }
    case "SQLITE_CONSTRAINT_TRIGGER":
      return new ValidationError([message.includes("course_full")
        ? "курс заповнений: немає вільних місць"
        : `порушено правило бази даних: ${message}`]);
    case "SQLITE_CONSTRAINT_FOREIGNKEY":
      return new ConflictError("Порушено посилальну цілісність даних");
    case "SQLITE_CONSTRAINT_CHECK":
    case "SQLITE_CONSTRAINT_NOTNULL":
      return new ValidationError([`порушено обмеження таблиці: ${message}`]);
    default:
      return err;
  }
}
