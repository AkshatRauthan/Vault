import { StatusCodes } from 'http-status-codes';
import type { Request, RequestHandler } from 'express';

import { handle } from '@vault/shared';
import type { ISessionContext } from '@vault/modules/session';

import { CosignService } from './cosign.service';
import type { CosignRequestParams, CosignVersionParams, CreateSignatureRequestBody } from './cosign.schema';

const currentSession = (req: Request): ISessionContext => req.session as ISessionContext;

export const CosignController: Record<string, RequestHandler> = {
    listInbox: handle(async (req, res) => {
        const requests = await CosignService.listInbox(currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ requests });
    }),

    listForVersion: handle(async (req, res) => {
        const { documentId, versionId } = req.params as unknown as CosignVersionParams;
        const requests = await CosignService.listForVersion(documentId, versionId, currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ requests });
    }),

    createRequest: handle(async (req, res) => {
        const request = await CosignService.createRequest(
            currentSession(req).data.userId,
            req.body as CreateSignatureRequestBody,
        );
        res.status(StatusCodes.CREATED).json({ request });
    }),

    signRequest: handle(async (req, res) => {
        const { requestId } = req.params as unknown as CosignRequestParams;
        const session = currentSession(req);
        const request = await CosignService.signRequest(requestId, {
            userId: session.data.userId,
            sessionId: session.id,
            ip: req.ip ?? 'unknown',
            userAgent: req.get('user-agent') ?? '',
        });
        res.status(StatusCodes.OK).json({ request });
    }),

    declineRequest: handle(async (req, res) => {
        const { requestId } = req.params as unknown as CosignRequestParams;
        const request = await CosignService.declineRequest(requestId, currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ request });
    }),

    cancelRequest: handle(async (req, res) => {
        const { requestId } = req.params as unknown as CosignRequestParams;
        await CosignService.cancelRequest(requestId, currentSession(req).data.userId);
        res.status(StatusCodes.NO_CONTENT).end();
    }),

    remindRequest: handle(async (req, res) => {
        const { requestId } = req.params as unknown as CosignRequestParams;
        const request = await CosignService.remindRequest(requestId, currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ request });
    }),
};
