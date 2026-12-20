export async function POST() {
    return Response.json(
        {
            error: 'LEGACY_ENDPOINT_DISABLED',
            message: 'This legacy order endpoint has been decommissioned. Please use /api/payment/create-order.'
        },
        { status: 410 }
    );
}

export async function GET() {
    return Response.json(
        {
            error: 'LEGACY_ENDPOINT_DISABLED',
            message: 'This legacy order endpoint has been decommissioned.'
        },
        { status: 410 }
    );
}
