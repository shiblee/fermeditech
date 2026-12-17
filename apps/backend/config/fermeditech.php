<?php

// Fermeditech settings. The names match the Node.js version's environment variables, so an existing
// installation keeps its values (above all APP_ENCRYPTION_KEY, which encrypted the stored MFA secrets).

return [
    /** Public origin of the website. State-changing API requests from any other origin are rejected. */
    'web_origin' => rtrim(env('WEB_ORIGIN', 'http://localhost:8000'), '/'),

    /** 64 hex characters: the AES-256-GCM key for stored secrets, and the captcha HMAC key. */
    'encryption_key' => env('APP_ENCRYPTION_KEY', ''),

    /** Two-factor sign-in for admins: off unless "true". */
    'admin_mfa_required' => filter_var(env('ADMIN_MFA_REQUIRED', false), FILTER_VALIDATE_BOOL),

    /** Uploaded files: STORAGE_DIR/public (served at /media) and STORAGE_DIR/private (signed links only). */
    'storage_dir' => env('STORAGE_DIR', storage_path('files')),

    /** Outgoing mail, e.g. smtps://user:password@smtp.example.com:465. Empty: e-mails are written to STORAGE_DIR/mail-outbox. */
    'smtp_url' => env('SMTP_URL', ''),
    'mail_from' => env('MAIL_FROM', 'Fermeditech <no-reply@fermeditech.nl>'),
    /** Send each e-mail at once in a background process (off in test runs, which process the queue themselves). */
    'mail_send_after_response' => ! in_array(env('APP_ENV'), ['testing', 'contract'], true),
    /** Command-line PHP for that background process. Empty: the `php` next to the web server's PHP binary. */
    'mail_worker_php' => env('MAIL_WORKER_PHP', ''),

    /** ClamAV daemon for scanning uploads. Empty: uploads are not scanned (shared hosting has no ClamAV). */
    'clamav_host' => env('CLAMAV_HOST', ''),
    'clamav_port' => (int) env('CLAMAV_PORT', 3310),

    'admin_session_idle_min' => (int) env('ADMIN_SESSION_IDLE_MIN', 30),
    'admin_session_max_hours' => (int) env('ADMIN_SESSION_MAX_HOURS', 12),

    /** Permission keys: every admin holds all of them (same list as packages/shared/src/permissions.ts). */
    'permission_actions' => [
        'view', 'create', 'edit', 'delete', 'archive', 'restore', 'publish',
        'approve', 'assign', 'transition', 'export', 'import', 'manage',
    ],
    'permission_modules' => [
        'dashboard', 'pages', 'menus', 'homepage', 'banners', 'faqs', 'testimonials',
        'products', 'categories', 'manufacturers', 'attributes', 'inventory',
        'service_requests', 'breakdowns', 'technicians',
        'holiday', 'destinations', 'training',
        'inquiries', 'documents', 'media', 'email_templates', 'email_logs',
        'translations', 'languages', 'seo', 'reports',
        'audit_logs', 'settings', 'integrations', 'privacy', 'system',
    ],
];
