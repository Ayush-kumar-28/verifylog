/**
 * Shared domain & HTTP error classes mapped cleanly by Express middleware.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
  }
}

export class BadRequestError extends AppError {
  constructor(message) {
    super(message, 400);
  }
}

export class NotFoundError extends AppError {
  constructor(message) {
    super(message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message) {
    super(message, 409);
  }
}

export class UpstreamError extends AppError {
  constructor(message) {
    super(message, 502);
  }
}

export class ConfigurationError extends AppError {
  constructor(message) {
    super(message, 503);
  }
}
