import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const status = error instanceof HttpException ? error.getStatus() : 500;
    if (status >= 500)
      request.log?.error(
        { status, kind: error instanceof Error ? error.name : 'unknown' },
        'Request failed',
      );
    http
      .getResponse<Response>()
      .status(status)
      .json({
        statusCode: status,
        requestId: request.id,
        message:
          status === 503
            ? 'Service unavailable'
            : status >= 500
              ? 'Internal server error'
              : error instanceof Error
                ? error.message
                : 'Request failed',
      });
  }
}
