export interface ApiResponse {
    error: boolean;
    reason: string;
}

export interface ApiErrorResponse {
    statusCode: number;
    code: string;
    message: string;
    details?: Record<string, unknown>;
}
