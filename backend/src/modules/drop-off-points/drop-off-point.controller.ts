import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/http/response.js';
import { createDropOffPointSchema, updateDropOffPointSchema } from './drop-off-point.schema.js';
import type { DropOffPointService } from './drop-off-point.service.js';

export class DropOffPointController {
  constructor(private readonly dropOffService: DropOffPointService) {}

  public list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const activeOnly = req.query.activeOnly !== 'false';
      const dropOffPoints = await this.dropOffService.list(req.auth!, activeOnly);
      sendSuccess(res, { dropOffPoints });
    } catch (err) {
      next(err);
    }
  };

  public create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = createDropOffPointSchema.parse(req.body);
      const dropOffPoint = await this.dropOffService.create(req.auth!, input);
      sendSuccess(res, { dropOffPoint }, 201);
    } catch (err) {
      next(err);
    }
  };

  public update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = updateDropOffPointSchema.parse(req.body);
      const dropOffPoint = await this.dropOffService.update(
        req.auth!,
        String(req.params.pointId),
        input
      );
      sendSuccess(res, { dropOffPoint });
    } catch (err) {
      next(err);
    }
  };
}
