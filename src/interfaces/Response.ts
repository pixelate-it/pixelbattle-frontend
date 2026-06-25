export interface BaseResponse {
    id: string;
}

export interface ErrorResponse {
    statusCode: number;
    code: string;
    message: string;
    details?: Record<string, unknown>;
}
