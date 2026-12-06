import multer from 'multer';
import { StatusCodes } from 'http-status-codes';
import { RequestHandler, Request } from 'express';

import { CustomError, handle } from '@vault/shared';
import { ISessionContext } from '../session';

import { UsersService } from './user.service';
import { TagAvailabilityQuery, UpdateProfileBody } from './user.schema';

const currentSession = (req: Request): ISessionContext => req.session as ISessionContext;

const avatarUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 },
}).single('file');

/**
 * Input is already validated and normalized by the validate middleware.
 * Routes that read req.session sit behind requireSession, so it's always set.
 */
export const UsersController: Record<string, RequestHandler> = {
    avatarMiddleware: avatarUpload as RequestHandler,

    getTagAvailability: handle(async (req, res) => {
        const { tag } = req.query as unknown as TagAvailabilityQuery;
        res.status(StatusCodes.OK).json({ available: await UsersService.isTagAvailable(tag) });
    }),

    updateMe: handle(async (req, res) => {
        const { name } = req.body as UpdateProfileBody;
        const user = await UsersService.updateUserName(currentSession(req).data.userId, name);
        res.status(StatusCodes.OK).json({ user });
    }),

    uploadAvatar: handle(async (req, res) => {
        if (!req.file) throw new CustomError('An image file is required', StatusCodes.BAD_REQUEST);
        const user = await UsersService.updateAvatar(currentSession(req).data.userId, req.file.buffer);
        res.status(StatusCodes.OK).json({ user });
    }),

    deleteAvatar: handle(async (req, res) => {
        const user = await UsersService.removeAvatar(currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ user });
    }),

    getAvatar: handle(async (req, res) => {
        const userId = String(req.params.userId || '');
        const { buffer, contentType } = await UsersService.getAvatar(userId);
        res.set('Content-Type', contentType);
        res.set('Cache-Control', 'public, max-age=3600');
        res.status(StatusCodes.OK).send(buffer);
    }),
};
