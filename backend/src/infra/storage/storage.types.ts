export interface IDocumentLocation {
    userId: string;
    orgId?: string;
    documentId: string;
    versionId: string;
}

export interface IUploadResult {
    path: string;
    sha256: string;
    size: number;
}