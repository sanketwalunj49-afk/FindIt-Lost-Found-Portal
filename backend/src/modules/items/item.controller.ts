import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/http/response.js';
import {
  createItemSchema,
  flagMediaSchema,
  listItemsQuerySchema,
  removeMediaSchema,
  updateItemSchema,
  updateItemStatusSchema,
  uploadMediaSchema,
} from './item.schema.js';
import type { ItemService } from './item.service.js';

export class ItemController {
  constructor(private readonly itemService: ItemService) {}

  public uploadMedia = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = uploadMediaSchema.parse(req.body);
      const media = await this.itemService.uploadMedia(req.auth!, input.dataUrl);
      sendSuccess(res, { media }, 201);
    } catch (err) {
      next(err);
    }
  };

  public getMediaBinary = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { buffer, mimeType } = await this.itemService.getMediaBinary(
        req.auth!,
        String(req.params.mediaId)
      );
      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  };

  public flagMedia = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = flagMediaSchema.parse(req.body);
      const result = await this.itemService.flagMedia(
        req.auth!,
        String(req.params.mediaId),
        input.reason
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public removeMedia = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = removeMediaSchema.parse(req.body);
      const result = await this.itemService.removeMedia(
        req.auth!,
        String(req.params.mediaId),
        input.reason
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = createItemSchema.parse(req.body);
      const headerKey = req.header('idempotency-key');
      const result = await this.itemService.createItem(req.auth!, input, headerKey);
      sendSuccess(res, result, result.idempotentReplay ? 200 : 201);
    } catch (err) {
      next(err);
    }
  };

  public list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = listItemsQuerySchema.parse(req.query);
      const result = await this.itemService.listItems(req.auth!, query);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const item = await this.itemService.getItemById(req.auth!, String(req.params.itemId));
      sendSuccess(res, { item });
    } catch (err) {
      next(err);
    }
  };

  public update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = updateItemSchema.parse(req.body);
      const result = await this.itemService.updateItem(
        req.auth!,
        String(req.params.itemId),
        input
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };

  public updateStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = updateItemStatusSchema.parse(req.body);
      const item = await this.itemService.updateItemStatus(
        req.auth!,
        String(req.params.itemId),
        input
      );
      sendSuccess(res, { item });
    } catch (err) {
      next(err);
    }
  };

  public renew = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const item = await this.itemService.renewItem(req.auth!, String(req.params.itemId));
      sendSuccess(res, { item });
    } catch (err) {
      next(err);
    }
  };

  public confirmCustody = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const item = await this.itemService.confirmCustody(req.auth!, String(req.params.itemId));
      sendSuccess(res, { item });
    } catch (err) {
      next(err);
    }
  };

  public remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const result = await this.itemService.deleteItem(
        req.auth!,
        String(req.params.itemId),
        reason
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  };
}
