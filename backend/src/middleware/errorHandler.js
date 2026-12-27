import { AppError } from '../utils/AppError.js';

export function toApiError(error) {
  if (error instanceof AppError) return error;
  if (error?.name === 'ValidationError' || error?.name === 'CastError') {
    return new AppError(400, 'INVALID_DATABASE_INPUT', 'The requested conversation data is invalid.');
  }
  if (error?.code === 11000) {
    return new AppError(409, 'DUPLICATE_RESOURCE', 'This conversation update conflicts with existing data.');
  }
  if (error?.name === 'MongoServerSelectionError' || error?.name === 'MongooseServerSelectionError') {
    return new AppError(503, 'DATABASE_UNAVAILABLE', 'MongoDB is temporarily unavailable. Please try again shortly.');
  }
  return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
}

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', 'The requested API endpoint was not found.'));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error?.type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'REQUEST_TOO_LARGE', message: 'The request is too large.' },
    });
  }

  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'The request body must be valid JSON.' },
    });
  }

  const apiError = toApiError(error);

  if (!(error instanceof AppError)) {
    console.error('Unhandled API error:', { name: error?.name ?? 'Error' });
  }

  return res.status(apiError.status).json({
    error: { code: apiError.code, message: apiError.message },
  });
}
