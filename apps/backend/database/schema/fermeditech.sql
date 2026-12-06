-- Fermeditech database schema for MariaDB 10.11 / MySQL 8 (utf8mb4). Loaded by the initial migration.
-- The same 55 tables the Node.js version uses, so existing data can be imported as-is.

-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `password_hash` MEDIUMTEXT NOT NULL,
    `type` ENUM('ADMIN', 'MANUFACTURER') NOT NULL,
    `name` MEDIUMTEXT NOT NULL,
    `phone` MEDIUMTEXT NULL,
    `locale` VARCHAR(191) NOT NULL DEFAULT 'nl',
    `email_verified_at` DATETIME(3) NULL,
    `mfa_secret_enc` MEDIUMTEXT NULL,
    `mfa_enabled_at` DATETIME(3) NULL,
    `failed_login_count` INTEGER NOT NULL DEFAULT 0,
    `locked_until` DATETIME(3) NULL,
    `last_login_at` DATETIME(3) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `manufacturer_id` CHAR(36) NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    UNIQUE INDEX `users_manufacturer_id_key`(`manufacturer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `csrf_secret` MEDIUMTEXT NOT NULL,
    `mfa_passed` BOOLEAN NOT NULL DEFAULT false,
    `ip` MEDIUMTEXT NULL,
    `user_agent` MEDIUMTEXT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sessions_user_id_idx`(`user_id`),
    INDEX `sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `auth_tokens` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `purpose` VARCHAR(191) NOT NULL,
    `token_hash` VARCHAR(191) NOT NULL,
    `payload` JSON NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `auth_tokens_token_hash_key`(`token_hash`),
    INDEX `auth_tokens_user_id_purpose_idx`(`user_id`, `purpose`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `actor_id` CHAR(36) NULL,
    `action` MEDIUMTEXT NOT NULL,
    `entity_type` VARCHAR(191) NOT NULL,
    `entity_id` VARCHAR(255) NOT NULL,
    `changes` JSON NULL,
    `ip` MEDIUMTEXT NULL,
    `user_agent` MEDIUMTEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_entity_type_entity_id_idx`(`entity_type`, `entity_id`),
    INDEX `audit_logs_actor_id_created_at_idx`(`actor_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `languages` (
    `code` VARCHAR(191) NOT NULL,
    `locale` MEDIUMTEXT NOT NULL,
    `name` MEDIUMTEXT NOT NULL,
    `is_enabled` BOOLEAN NOT NULL DEFAULT true,
    `is_default` BOOLEAN NOT NULL DEFAULT false,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `url_segments` JSON NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `translation_strings` (
    `id` CHAR(36) NOT NULL,
    `namespace` VARCHAR(191) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `locale` VARCHAR(191) NOT NULL,
    `value` MEDIUMTEXT NOT NULL,
    `status` ENUM('MISSING', 'DRAFT', 'IN_REVIEW', 'APPROVED') NOT NULL DEFAULT 'APPROVED',
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `translation_strings_namespace_key_locale_key`(`namespace`, `key`, `locale`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `settings` (
    `key` VARCHAR(191) NOT NULL,
    `group` MEDIUMTEXT NOT NULL,
    `value` JSON NULL,
    `value_enc` MEDIUMTEXT NULL,
    `is_public` BOOLEAN NOT NULL DEFAULT false,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `setting_translations` (
    `setting_key` VARCHAR(191) NOT NULL,
    `locale` VARCHAR(191) NOT NULL,
    `value` JSON NOT NULL,

    PRIMARY KEY (`setting_key`, `locale`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pages` (
    `id` CHAR(36) NOT NULL,
    `system_key` VARCHAR(191) NULL,
    `template` VARCHAR(191) NOT NULL DEFAULT 'default',
    `parent_id` CHAR(36) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `pages_system_key_key`(`system_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `page_translations` (
    `id` CHAR(36) NOT NULL,
    `page_id` CHAR(36) NOT NULL,
    `locale` VARCHAR(191) NOT NULL,
    `title` MEDIUMTEXT NOT NULL,
    `slug` VARCHAR(255) NOT NULL,
    `summary` MEDIUMTEXT NULL,
    `status` ENUM('DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `translation_status` ENUM('MISSING', 'DRAFT', 'IN_REVIEW', 'APPROVED') NOT NULL DEFAULT 'DRAFT',
    `publish_at` DATETIME(3) NULL,
    `reviewed_by` CHAR(36) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `seo` JSON NULL,
    `updated_by` CHAR(36) NULL,
    `ai_generated_at` DATETIME(3) NULL,
    `draft` JSON NULL,
    `draft_updated_at` DATETIME(3) NULL,
    `draft_updated_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `page_translations_page_id_locale_key`(`page_id`, `locale`),
    UNIQUE INDEX `page_translations_locale_slug_key`(`locale`, `slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `page_sections` (
    `id` CHAR(36) NOT NULL,
    `page_translation_id` CHAR(36) NOT NULL,
    `type` MEDIUMTEXT NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `is_visible` BOOLEAN NOT NULL DEFAULT true,
    `background` JSON NULL,
    `data` JSON NOT NULL,
    `publish_at` DATETIME(3) NULL,
    `unpublish_at` DATETIME(3) NULL,

    INDEX `page_sections_page_translation_id_sort_order_idx`(`page_translation_id`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `page_versions` (
    `id` CHAR(36) NOT NULL,
    `page_translation_id` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `snapshot` JSON NOT NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `page_versions_page_translation_id_version_key`(`page_translation_id`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `menus` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `name` MEDIUMTEXT NOT NULL,

    UNIQUE INDEX `menus_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `menu_items` (
    `id` CHAR(36) NOT NULL,
    `menu_id` CHAR(36) NOT NULL,
    `parent_id` CHAR(36) NULL,
    `link_type` MEDIUMTEXT NOT NULL,
    `page_id` CHAR(36) NULL,
    `route_key` MEDIUMTEXT NULL,
    `category_id` CHAR(36) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_visible` BOOLEAN NOT NULL DEFAULT true,

    INDEX `menu_items_menu_id_parent_id_sort_order_idx`(`menu_id`, `parent_id`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `menu_item_translations` (
    `menu_item_id` CHAR(36) NOT NULL,
    `locale` VARCHAR(191) NOT NULL,
    `label` MEDIUMTEXT NOT NULL,
    `url` MEDIUMTEXT NULL,
    `is_visible` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`menu_item_id`, `locale`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faqs` (
    `id` CHAR(36) NOT NULL,
    `group` MEDIUMTEXT NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faq_translations` (
    `faq_id` CHAR(36) NOT NULL,
    `locale` VARCHAR(191) NOT NULL,
    `question` MEDIUMTEXT NOT NULL,
    `answer` MEDIUMTEXT NOT NULL,
    `status` ENUM('DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',

    PRIMARY KEY (`faq_id`, `locale`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `testimonials` (
    `id` CHAR(36) NOT NULL,
    `author_name` MEDIUMTEXT NOT NULL,
    `author_role` MEDIUMTEXT NULL,
    `consent_at` DATETIME(3) NOT NULL,
    `consent_proof` MEDIUMTEXT NULL,
    `is_approved` BOOLEAN NOT NULL DEFAULT false,
    `translations` JSON NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `media_folders` (
    `id` CHAR(36) NOT NULL,
    `name` MEDIUMTEXT NOT NULL,
    `parent_id` CHAR(36) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `media` (
    `id` CHAR(36) NOT NULL,
    `folder_id` CHAR(36) NULL,
    `visibility` ENUM('PUBLIC', 'PRIVATE') NOT NULL DEFAULT 'PUBLIC',
    `storage_key` VARCHAR(191) NOT NULL,
    `original_name` MEDIUMTEXT NOT NULL,
    `mime_type` MEDIUMTEXT NOT NULL,
    `size_bytes` INTEGER NOT NULL,
    `width` INTEGER NULL,
    `height` INTEGER NULL,
    `variants` JSON NULL,
    `checksum` MEDIUMTEXT NOT NULL,
    `scan_status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `alt_text` JSON NULL,
    `source_url` MEDIUMTEXT NULL,
    `usage_count` INTEGER NOT NULL DEFAULT 0,
    `uploaded_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `media_storage_key_key`(`storage_key`),
    INDEX `media_visibility_created_at_idx`(`visibility`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `documents` (
    `id` CHAR(36) NOT NULL,
    `type` ENUM('MANUAL', 'DATASHEET', 'CERTIFICATE', 'BROCHURE', 'OTHER') NOT NULL,
    `visibility` ENUM('PUBLIC', 'PRIVATE') NOT NULL DEFAULT 'PUBLIC',
    `locale` MEDIUMTEXT NULL,
    `title` JSON NOT NULL,
    `expires_at` DATETIME(3) NULL,
    `status` ENUM('DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_versions` (
    `id` CHAR(36) NOT NULL,
    `document_id` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `media_id` CHAR(36) NOT NULL,
    `is_current` BOOLEAN NOT NULL DEFAULT true,
    `notes` MEDIUMTEXT NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `document_versions_document_id_version_key`(`document_id`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `manufacturers` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `slug` VARCHAR(255) NOT NULL,
    `logo_id` CHAR(36) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `show_logo` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `manufacturers_name_key`(`name`),
    UNIQUE INDEX `manufacturers_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `categories` (
    `id` CHAR(36) NOT NULL,
    `image_id` CHAR(36) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `category_translations` (
    `id` CHAR(36) NOT NULL,
    `category_id` CHAR(36) NOT NULL,
    `locale` VARCHAR(191) NOT NULL,
    `name` MEDIUMTEXT NOT NULL,
    `slug` VARCHAR(255) NOT NULL,
    `seo` JSON NULL,

    UNIQUE INDEX `category_translations_category_id_locale_key`(`category_id`, `locale`),
    UNIQUE INDEX `category_translations_locale_slug_key`(`locale`, `slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` CHAR(36) NOT NULL,
    `manufacturer_id` CHAR(36) NOT NULL,
    `category_id` CHAR(36) NOT NULL,
    `model_number` MEDIUMTEXT NULL,
    `sku` VARCHAR(191) NULL,
    `availability` ENUM('IN_STOCK', 'LIMITED_STOCK', 'OUT_OF_STOCK', 'ON_REQUEST', 'RENTAL_ONLY', 'COMING_SOON', 'DISCONTINUED') NOT NULL DEFAULT 'ON_REQUEST',
    `is_catalogue_listed` BOOLEAN NOT NULL DEFAULT true,
    `sale_enabled` BOOLEAN NOT NULL DEFAULT false,
    `rental_enabled` BOOLEAN NOT NULL DEFAULT false,
    `maintenance_enabled` BOOLEAN NOT NULL DEFAULT true,
    `is_featured` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `products_sku_key`(`sku`),
    INDEX `products_category_id_availability_idx`(`category_id`, `availability`),
    INDEX `products_manufacturer_id_idx`(`manufacturer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_translations` (
    `id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `locale` VARCHAR(191) NOT NULL,
    `name` MEDIUMTEXT NOT NULL,
    `slug` VARCHAR(255) NOT NULL,
    `short_description` MEDIUMTEXT NULL,
    `full_description` MEDIUMTEXT NULL,
    `key_features` JSON NULL,
    `intended_use` MEDIUMTEXT NULL,
    `safety_info` MEDIUMTEXT NULL,
    `warranty_info` MEDIUMTEXT NULL,
    `seo` JSON NULL,
    `updated_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `product_translations_product_id_locale_key`(`product_id`, `locale`),
    UNIQUE INDEX `product_translations_locale_slug_key`(`locale`, `slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_images` (
    `id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `media_id` CHAR(36) NOT NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `product_images_product_id_media_id_key`(`product_id`, `media_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_documents` (
    `product_id` CHAR(36) NOT NULL,
    `document_id` CHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`product_id`, `document_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_attributes` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `data_type` MEDIUMTEXT NOT NULL,
    `unit` MEDIUMTEXT NULL,
    `is_filterable` BOOLEAN NOT NULL DEFAULT false,
    `group` VARCHAR(191) NOT NULL DEFAULT 'general',
    `labels` JSON NOT NULL,

    UNIQUE INDEX `product_attributes_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_attribute_values` (
    `product_id` CHAR(36) NOT NULL,
    `attribute_id` CHAR(36) NOT NULL,
    `value_number` DECIMAL(12, 3) NULL,
    `value_text` MEDIUMTEXT NULL,
    `value_bool` BOOLEAN NULL,

    INDEX `product_attribute_values_attribute_id_value_number_idx`(`attribute_id`, `value_number`),
    PRIMARY KEY (`product_id`, `attribute_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_relationships` (
    `from_id` CHAR(36) NOT NULL,
    `to_id` CHAR(36) NOT NULL,
    `type` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`from_id`, `to_id`, `type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_units` (
    `id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `serial_number` VARCHAR(191) NOT NULL,
    `condition` ENUM('AVAILABLE', 'ASSIGNED', 'IN_MAINTENANCE', 'DAMAGED', 'RETIRED') NOT NULL DEFAULT 'AVAILABLE',
    `purpose` VARCHAR(191) NOT NULL DEFAULT 'LOAN',
    `notes` MEDIUMTEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `inventory_units_product_id_condition_idx`(`product_id`, `condition`),
    UNIQUE INDEX `inventory_units_product_id_serial_number_key`(`product_id`, `serial_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_movements` (
    `id` CHAR(36) NOT NULL,
    `unit_id` CHAR(36) NOT NULL,
    `type` ENUM('RECEIPT', 'RELEASE', 'ASSIGN_OUT', 'ASSIGN_RETURN', 'SALE', 'MAINTENANCE_IN', 'MAINTENANCE_OUT', 'WRITE_OFF', 'ADJUSTMENT') NOT NULL,
    `reference` MEDIUMTEXT NULL,
    `actor_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `stock_movements_unit_id_created_at_idx`(`unit_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technicians` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `skills` JSON NULL,
    `region` MEDIUMTEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `technicians_user_id_key`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_requests` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `type` ENUM('MAINTENANCE', 'REPAIR', 'BREAKDOWN', 'INSTALLATION', 'INSPECTION') NOT NULL,
    `status` VARCHAR(191) NOT NULL,
    `priority` ENUM('LOW', 'NORMAL', 'HIGH', 'URGENT') NOT NULL DEFAULT 'NORMAL',
    `contact_name` MEDIUMTEXT NOT NULL,
    `contact_email` VARCHAR(255) NOT NULL,
    `contact_phone` MEDIUMTEXT NULL,
    `inquiry_id` CHAR(36) NULL,
    `manufacturer_name` MEDIUMTEXT NULL,
    `model_name` MEDIUMTEXT NULL,
    `serial_number` MEDIUMTEXT NULL,
    `issue_description` MEDIUMTEXT NOT NULL,
    `service_location` JSON NULL,
    `preferred_date` DATE NULL,
    `requires_replacement` BOOLEAN NOT NULL DEFAULT false,
    `parts_required` JSON NULL,
    `work_performed` MEDIUMTEXT NULL,
    `costs` JSON NULL,
    `checklist` JSON NULL,
    `quality_approved_by` CHAR(36) NULL,
    `quality_approved_at` DATETIME(3) NULL,
    `next_maintenance_at` DATE NULL,
    `responded_at` DATETIME(3) NULL,
    `resolved_at` DATETIME(3) NULL,
    `locale` VARCHAR(191) NOT NULL DEFAULT 'nl',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `service_requests_reference_key`(`reference`),
    UNIQUE INDEX `service_requests_inquiry_id_key`(`inquiry_id`),
    INDEX `service_requests_type_status_priority_idx`(`type`, `status`, `priority`),
    INDEX `service_requests_contact_email_idx`(`contact_email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technician_assignments` (
    `id` CHAR(36) NOT NULL,
    `service_request_id` CHAR(36) NOT NULL,
    `technician_id` CHAR(36) NOT NULL,
    `assigned_by` CHAR(36) NULL,
    `assigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `unassigned_at` DATETIME(3) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `appointments` (
    `id` CHAR(36) NOT NULL,
    `service_request_id` CHAR(36) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PLANNED',
    `notes` MEDIUMTEXT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_status_history` (
    `id` CHAR(36) NOT NULL,
    `service_request_id` CHAR(36) NOT NULL,
    `from_status` MEDIUMTEXT NULL,
    `to_status` MEDIUMTEXT NOT NULL,
    `note` MEDIUMTEXT NULL,
    `is_internal` BOOLEAN NOT NULL DEFAULT true,
    `actor_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `service_status_history_service_request_id_created_at_idx`(`service_request_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_reports` (
    `id` CHAR(36) NOT NULL,
    `service_request_id` CHAR(36) NOT NULL,
    `media_id` CHAR(36) NOT NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_destinations` (
    `id` CHAR(36) NOT NULL,
    `country` CHAR(2) NOT NULL,
    `region` VARCHAR(191) NULL,
    `is_covered` BOOLEAN NOT NULL DEFAULT false,
    `lead_time_days` INTEGER NULL,
    `partner_name` MEDIUMTEXT NULL,
    `notes` JSON NULL,

    UNIQUE INDEX `service_destinations_country_region_key`(`country`, `region`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `holiday_requests` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `contact_name` MEDIUMTEXT NOT NULL,
    `contact_email` VARCHAR(255) NOT NULL,
    `contact_phone` MEDIUMTEXT NULL,
    `inquiry_id` CHAR(36) NULL,
    `status` VARCHAR(191) NOT NULL,
    `destination_country` CHAR(2) NULL,
    `destination_city` MEDIUMTEXT NOT NULL,
    `destination_address` JSON NOT NULL,
    `accommodation_type` MEDIUMTEXT NULL,
    `travel_from` DATE NOT NULL,
    `travel_to` DATE NOT NULL,
    `arrival_time` MEDIUMTEXT NULL,
    `departure_time` MEDIUMTEXT NULL,
    `is_flying` BOOLEAN NOT NULL DEFAULT false,
    `equipment` JSON NOT NULL,
    `existing_device` MEDIUMTEXT NULL,
    `hcp_confirmed` BOOLEAN NOT NULL,
    `notes` MEDIUMTEXT NULL,
    `health_data_consent_at` DATETIME(3) NULL,
    `privacy_ack_at` DATETIME(3) NULL,
    `internal_notes` MEDIUMTEXT NULL,
    `source` VARCHAR(191) NOT NULL DEFAULT 'website',
    `retention_until` DATETIME(3) NULL,
    `locale` VARCHAR(191) NOT NULL DEFAULT 'nl',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `holiday_requests_reference_key`(`reference`),
    UNIQUE INDEX `holiday_requests_inquiry_id_key`(`inquiry_id`),
    INDEX `holiday_requests_status_travel_from_idx`(`status`, `travel_from`),
    INDEX `holiday_requests_contact_email_idx`(`contact_email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `holiday_status_history` (
    `id` CHAR(36) NOT NULL,
    `request_id` CHAR(36) NOT NULL,
    `from_status` MEDIUMTEXT NULL,
    `to_status` MEDIUMTEXT NOT NULL,
    `note` MEDIUMTEXT NULL,
    `is_internal` BOOLEAN NOT NULL DEFAULT true,
    `actor_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `holiday_status_history_request_id_created_at_idx`(`request_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `delivery_schedules` (
    `id` CHAR(36) NOT NULL,
    `request_id` CHAR(36) NOT NULL,
    `kind` MEDIUMTEXT NOT NULL,
    `planned_at` DATETIME(3) NOT NULL,
    `done_at` DATETIME(3) NULL,
    `carrier` MEDIUMTEXT NULL,
    `notes` MEDIUMTEXT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inquiries` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `type` ENUM('CONTACT', 'PRODUCT_INFO', 'SALES_QUOTE', 'RENTAL', 'MAINTENANCE', 'REPAIR', 'BREAKDOWN', 'HOLIDAY', 'TRAINING', 'CONSULTATION') NOT NULL,
    `source` MEDIUMTEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL,
    `priority` ENUM('LOW', 'NORMAL', 'HIGH', 'URGENT') NOT NULL DEFAULT 'NORMAL',
    `contact_name` MEDIUMTEXT NOT NULL,
    `contact_email` VARCHAR(255) NOT NULL,
    `contact_phone` MEDIUMTEXT NULL,
    `contact_address` JSON NULL,
    `assigned_to` CHAR(36) NULL,
    `subject` MEDIUMTEXT NULL,
    `message` MEDIUMTEXT NULL,
    `payload` JSON NULL,
    `product_id` CHAR(36) NULL,
    `locale` VARCHAR(191) NOT NULL DEFAULT 'nl',
    `privacy_ack_at` DATETIME(3) NOT NULL,
    `follow_up_at` DATETIME(3) NULL,
    `tags` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `archived_at` DATETIME(3) NULL,

    UNIQUE INDEX `inquiries_reference_key`(`reference`),
    INDEX `inquiries_type_status_idx`(`type`, `status`),
    INDEX `inquiries_assigned_to_status_idx`(`assigned_to`, `status`),
    INDEX `inquiries_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inquiry_notes` (
    `id` CHAR(36) NOT NULL,
    `inquiry_id` CHAR(36) NOT NULL,
    `kind` MEDIUMTEXT NOT NULL,
    `body` MEDIUMTEXT NOT NULL,
    `is_internal` BOOLEAN NOT NULL DEFAULT true,
    `actor_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `inquiry_notes_inquiry_id_created_at_idx`(`inquiry_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inquiry_attachments` (
    `inquiry_id` CHAR(36) NOT NULL,
    `media_id` CHAR(36) NOT NULL,

    PRIMARY KEY (`inquiry_id`, `media_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reference_counters` (
    `prefix` VARCHAR(191) NOT NULL,
    `year` INTEGER NOT NULL,
    `value` INTEGER NOT NULL,

    PRIMARY KEY (`prefix`, `year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_templates` (
    `id` CHAR(36) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `variables` JSON NOT NULL,

    UNIQUE INDEX `email_templates_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_template_translations` (
    `template_id` CHAR(36) NOT NULL,
    `updated_by` CHAR(36) NULL,
    `locale` VARCHAR(191) NOT NULL,
    `subject` MEDIUMTEXT NOT NULL,
    `body_html` MEDIUMTEXT NOT NULL,
    `body_text` MEDIUMTEXT NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`template_id`, `locale`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_logs` (
    `id` CHAR(36) NOT NULL,
    `idempotency_key` VARCHAR(191) NOT NULL,
    `recipient` MEDIUMTEXT NOT NULL,
    `template_key` MEDIUMTEXT NOT NULL,
    `locale` MEDIUMTEXT NOT NULL,
    `related_type` MEDIUMTEXT NULL,
    `related_id` MEDIUMTEXT NULL,
    `status` ENUM('QUEUED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED') NOT NULL DEFAULT 'QUEUED',
    `provider_message_id` MEDIUMTEXT NULL,
    `failure_reason` MEDIUMTEXT NULL,
    `retry_count` INTEGER NOT NULL DEFAULT 0,
    `subject` MEDIUMTEXT NULL,
    `payload` JSON NULL,
    `next_attempt_at` DATETIME(3) NULL,
    `sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `email_logs_idempotency_key_key`(`idempotency_key`),
    INDEX `email_logs_status_created_at_idx`(`status`, `created_at`),
    INDEX `email_logs_status_next_attempt_at_idx`(`status`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consent_records` (
    `id` CHAR(36) NOT NULL,
    `subject_key` VARCHAR(191) NOT NULL,
    `purpose` ENUM('NECESSARY') NOT NULL,
    `granted` BOOLEAN NOT NULL,
    `policy_version` MEDIUMTEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `consent_records_subject_key_purpose_created_at_idx`(`subject_key`, `purpose`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `retention_policies` (
    `entity` VARCHAR(191) NOT NULL,
    `retain_days` INTEGER NOT NULL,
    `action` MEDIUMTEXT NOT NULL,
    `legal_basis` MEDIUMTEXT NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `last_run_at` DATETIME(3) NULL,
    `last_result` JSON NULL,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`entity`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `unit_assignments` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `unit_id` CHAR(36) NOT NULL,
    `contact_name` VARCHAR(255) NOT NULL,
    `contact_email` VARCHAR(255) NULL,
    `contact_phone` MEDIUMTEXT NULL,
    `contact_street` MEDIUMTEXT NULL,
    `contact_postal_code` MEDIUMTEXT NULL,
    `contact_city` MEDIUMTEXT NULL,
    `assigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `assigned_by` CHAR(36) NULL,
    `expected_return_at` DATE NULL,
    `returned_at` DATETIME(3) NULL,
    `returned_by` CHAR(36) NULL,
    `return_condition` ENUM('AVAILABLE', 'ASSIGNED', 'IN_MAINTENANCE', 'DAMAGED', 'RETIRED') NULL,
    `notes` MEDIUMTEXT NULL,
    `return_notes` MEDIUMTEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `unit_assignments_reference_key`(`reference`),
    INDEX `unit_assignments_contact_name_idx`(`contact_name`),
    INDEX `unit_assignments_unit_id_assigned_at_idx`(`unit_id`, `assigned_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `unit_events` (
    `id` CHAR(36) NOT NULL,
    `unit_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `assignment_id` CHAR(36) NULL,
    `type` ENUM('RECEIVED', 'ASSIGNED', 'RETURNED', 'CONDITION_CHANGED', 'NOTE', 'EXPECTED_RETURN_CHANGED') NOT NULL,
    `data` JSON NOT NULL,
    `actor_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `unit_events_unit_id_created_at_idx`(`unit_id`, `created_at`),
    INDEX `unit_events_product_id_created_at_idx`(`product_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_manufacturer_id_fkey` FOREIGN KEY (`manufacturer_id`) REFERENCES `manufacturers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `setting_translations` ADD CONSTRAINT `setting_translations_setting_key_fkey` FOREIGN KEY (`setting_key`) REFERENCES `settings`(`key`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pages` ADD CONSTRAINT `pages_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `pages`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_translations` ADD CONSTRAINT `page_translations_page_id_fkey` FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_sections` ADD CONSTRAINT `page_sections_page_translation_id_fkey` FOREIGN KEY (`page_translation_id`) REFERENCES `page_translations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_versions` ADD CONSTRAINT `page_versions_page_translation_id_fkey` FOREIGN KEY (`page_translation_id`) REFERENCES `page_translations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `menu_items` ADD CONSTRAINT `menu_items_menu_id_fkey` FOREIGN KEY (`menu_id`) REFERENCES `menus`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `menu_items` ADD CONSTRAINT `menu_items_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `menu_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `menu_item_translations` ADD CONSTRAINT `menu_item_translations_menu_item_id_fkey` FOREIGN KEY (`menu_item_id`) REFERENCES `menu_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faq_translations` ADD CONSTRAINT `faq_translations_faq_id_fkey` FOREIGN KEY (`faq_id`) REFERENCES `faqs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `media_folders` ADD CONSTRAINT `media_folders_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `media_folders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `media` ADD CONSTRAINT `media_folder_id_fkey` FOREIGN KEY (`folder_id`) REFERENCES `media_folders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_versions` ADD CONSTRAINT `document_versions_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_versions` ADD CONSTRAINT `document_versions_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `category_translations` ADD CONSTRAINT `category_translations_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_manufacturer_id_fkey` FOREIGN KEY (`manufacturer_id`) REFERENCES `manufacturers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_translations` ADD CONSTRAINT `product_translations_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_images` ADD CONSTRAINT `product_images_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_documents` ADD CONSTRAINT `product_documents_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_documents` ADD CONSTRAINT `product_documents_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_attribute_values` ADD CONSTRAINT `product_attribute_values_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_attribute_values` ADD CONSTRAINT `product_attribute_values_attribute_id_fkey` FOREIGN KEY (`attribute_id`) REFERENCES `product_attributes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_relationships` ADD CONSTRAINT `product_relationships_from_id_fkey` FOREIGN KEY (`from_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_relationships` ADD CONSTRAINT `product_relationships_to_id_fkey` FOREIGN KEY (`to_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_units` ADD CONSTRAINT `inventory_units_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_unit_id_fkey` FOREIGN KEY (`unit_id`) REFERENCES `inventory_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technicians` ADD CONSTRAINT `technicians_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_assignments` ADD CONSTRAINT `technician_assignments_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_assignments` ADD CONSTRAINT `technician_assignments_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technicians`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_status_history` ADD CONSTRAINT `service_status_history_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_reports` ADD CONSTRAINT `service_reports_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `holiday_status_history` ADD CONSTRAINT `holiday_status_history_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `holiday_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `delivery_schedules` ADD CONSTRAINT `delivery_schedules_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `holiday_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inquiry_notes` ADD CONSTRAINT `inquiry_notes_inquiry_id_fkey` FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inquiry_attachments` ADD CONSTRAINT `inquiry_attachments_inquiry_id_fkey` FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_template_translations` ADD CONSTRAINT `email_template_translations_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `email_templates`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `unit_assignments` ADD CONSTRAINT `unit_assignments_unit_id_fkey` FOREIGN KEY (`unit_id`) REFERENCES `inventory_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `unit_events` ADD CONSTRAINT `unit_events_unit_id_fkey` FOREIGN KEY (`unit_id`) REFERENCES `inventory_units`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `unit_events` ADD CONSTRAINT `unit_events_assignment_id_fkey` FOREIGN KEY (`assignment_id`) REFERENCES `unit_assignments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Rules carried over from the earlier databases
-- A unit has at most one open assignment. MariaDB cannot index an expression over a foreign-key column, so the
-- application enforces this: it locks the unit row (SELECT … FOR UPDATE) and checks for an open assignment first.
ALTER TABLE `unit_assignments` ADD CONSTRAINT `unit_assignments_return_after_assign` CHECK (`returned_at` IS NULL OR `returned_at` >= `assigned_at`);
