// Помилки застосунку; exitCode – код завершення процесу для CLI
export class AppError extends Error {
  constructor(message, { code = "APP_ERROR", exitCode = 1, details = [] } = {}) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.exitCode = exitCode;
    this.details = details;
  }
}

export class UsageError extends AppError {
  constructor(message) {
    super(message, { code: "USAGE", exitCode: 2 });
  }
}

export class ValidationError extends AppError {
  constructor(details) {
    super("Дані не пройшли перевірку", {
      code: "VALIDATION",
      exitCode: 3,
      details,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(entity, id) {
    super(`${entity}: запис з id=${id} не знайдено`, { code: "NOT_FOUND", exitCode: 4 });
  }
}

export class ConflictError extends AppError {
  constructor(message, details = []) {
    super(message, { code: "CONFLICT", exitCode: 5, details });
  }
}
