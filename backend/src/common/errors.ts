import {
  NotFoundException,
  ConflictException,
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

@Catch()
export class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') error = new NotFoundException();
      else if (error.code === 'P2002')
        error = new ConflictException('Record already exists');
      else if (error.code === 'P2003')
        error = new ConflictException('Related record is missing or in use');
    }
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
