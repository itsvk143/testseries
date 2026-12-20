import clientPromise from '@/lib/mongodb';
import { checkRateLimit, getClientIp } from '@/lib/security';

export async function POST(request) {
    try {
        const rl = checkRateLimit(`contact:${getClientIp(request)}`, { maxRequests: 5, windowMs: 60_000 });
        if (!rl.allowed) {
            return Response.json(
                { error: 'Too many messages sent. Please try again in a minute.' },
                { status: 429 }
            );
        }
        const body = await request.json();
        const { name, email, phone, exam, subject, message } = body;

        if (!name || !email || !message) {
            return Response.json(
                { error: 'Name, email, and message are required fields.' },
                { status: 400 }
            );
        }

        const client = await clientPromise;
        const db = client.db('testseries');

        const contactEntry = {
            name: String(name).trim(),
            email: String(email).trim().toLowerCase(),
            phone: phone ? String(phone).trim() : '',
            exam: exam ? String(exam).trim() : 'General',
            subject: subject ? String(subject).trim() : 'Inquiry',
            message: String(message).trim(),
            status: 'NEW',
            createdAt: new Date(),
        };

        const result = await db.collection('contactMessages').insertOne(contactEntry);

        return Response.json({
            success: true,
            message: 'Your message has been received! Our support team will get back to you shortly.',
            id: result.insertedId
        });
    } catch (error) {
        console.error('Contact API error:', error);
        return Response.json(
            { error: 'An error occurred while sending your message. Please reach us directly via WhatsApp or Phone.' },
            { status: 500 }
        );
    }
}
