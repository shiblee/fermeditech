<?php

namespace App\Exceptions;

use RuntimeException;

/** An API error with a status, a machine code and a message: {"error": {"code", "message", "details"}}. */
class ApiError extends RuntimeException
{
    public function __construct(public int $status, public string $errorCode, string $message, public mixed $details = null)
    {
        parent::__construct($message);
    }

    public static function notFound(string $what = 'Resource'): self
    {
        return new self(404, 'NOT_FOUND', "{$what} not found");
    }

    public static function forbidden(string $message = 'You do not have permission for this action'): self
    {
        return new self(403, 'FORBIDDEN', $message);
    }

    public static function badRequest(string $message, mixed $details = null): self
    {
        return new self(400, 'BAD_REQUEST', $message, $details);
    }

    public static function conflict(string $message, mixed $details = null): self
    {
        return new self(409, 'CONFLICT', $message, $details);
    }
}
