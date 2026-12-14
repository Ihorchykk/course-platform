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

// Помилки HTTP-шару (ЛР3–ЛР4). exitCode – для сумісності з обробником CLI
export class BadRequestError extends AppError {
  constructor(details) {
    super("Запит не відповідає схемі", { code: "BAD_REQUEST", exitCode: 2, details });
  }
}

export class PreconditionFailedError extends AppError {
  constructor(message = "Ресурс змінено іншим клієнтом: ETag не збігається з If-Match") {
    super(message, { code: "PRECONDITION_FAILED", exitCode: 5 });
  }
}

export class TooManyRequestsError extends AppError {
  constructor() {
    super("Перевищено ліміт запитів, спробуйте пізніше", { code: "RATE_LIMIT" });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Потрібна автентифікація") {
    super(message, { code: "UNAUTHORIZED", exitCode: 1 });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Недостатньо прав для цієї операції") {
    super(message, { code: "FORBIDDEN", exitCode: 1 });
  }
}
