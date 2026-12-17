import { NextResponse } from 'next/server';
import path from 'path';
import crypto from 'crypto';
import { writeFile, mkdir } from 'fs/promises';
import { auth } from '@/lib/auth';
import { requireAdminSession } from '@/lib/security';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TO_EXT = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
};

function hasValidImageMagicBytes(buffer, ext) {
    if (!buffer || buffer.length < 12) return false;
    if (ext === 'png') {
        return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
    }
    if (ext === 'jpg') {
        return buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
    }
    if (ext === 'gif') {
        const header = buffer.subarray(0, 6).toString('ascii');
        return header === 'GIF87a' || header === 'GIF89a';
    }
    if (ext === 'webp') {
        return buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
               buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    return false;
}

export const POST = async (req) => {
    const adminCheck = await requireAdminSession(auth);
    if (!adminCheck.ok) {
        return adminCheck.response;
    }

    const formData = await req.formData();
    const file = formData.get('file');

    if (!file || typeof file === 'string') {
        return NextResponse.json({ error: 'No valid file received.' }, { status: 400 });
    }

    const ext = ALLOWED_MIME_TO_EXT[(file.type || '').toLowerCase()];
    if (!ext) {
        return NextResponse.json(
            { error: 'Unsupported file type. Only PNG, JPG, JPEG, WebP, and GIF images are allowed.' },
            { status: 400 }
        );
    }

    if (typeof file.size === 'number' && file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
            { error: 'File too large. Maximum allowed size is 5 MB.' },
            { status: 413 }
        );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
            { error: 'Invalid file size. Must be between 1 byte and 5 MB.' },
            { status: 400 }
        );
    }

    if (!hasValidImageMagicBytes(buffer, ext)) {
        return NextResponse.json(
            { error: 'File content does not match declared image format.' },
            { status: 400 }
        );
    }

    const safeFilename = `${Date.now()}_${crypto.randomUUID()}.${ext}`;
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');

    try {
        await mkdir(uploadsDir, { recursive: true });
        await writeFile(path.join(uploadsDir, safeFilename), buffer);
        return NextResponse.json({ success: true, url: `/uploads/${safeFilename}` });
    } catch (error) {
        console.error('Error uploading file:', error);
        return NextResponse.json({ success: false, error: 'Upload failed' }, { status: 500 });
    }
};
