import { Schema, model } from 'mongoose';
import { uuidv7 } from 'uuidv7';

export interface IOrganisation {
    _id: string;
    orgId: string;
    name: string;
    slug: string;
    description?: string;
    createdBy: string;
    logoPath?: string;
    logoUpdatedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const stripInternalId = (_doc: unknown, ret: Record<string, unknown>) => {
    delete ret._id;
    return ret;
};

const organisationSchema = new Schema<IOrganisation>(
    {
        _id: { type: String, default: () => uuidv7(), alias: 'orgId' },
        name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
        slug: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            match: /^[a-z][a-z0-9_-]{2,29}$/,
        },
        description: { type: String, trim: true, maxlength: 300 },
        createdBy: { type: String, required: true, index: true },
        logoPath: { type: String },
        logoUpdatedAt: { type: Date },
    },
    {
        timestamps: true,
        versionKey: false,
        id: false,
        toJSON: { virtuals: true, transform: stripInternalId },
        toObject: { virtuals: true, transform: stripInternalId },
    },
);

export const OrganisationModel = model<IOrganisation>('Organisation', organisationSchema);
