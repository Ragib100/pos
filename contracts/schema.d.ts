// Generated from contracts/schema.yml by frontend/scripts/gen-api.mjs (openapi-typescript).
// Do not edit by hand: run `pnpm gen:api` in frontend/ after the schema changes.

export interface paths {
    "/api/v1/adjustment-reasons": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["adjustment_reasons_list"];
        put?: never;
        post: operations["adjustment_reasons_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/adjustment-reasons/{reason_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["adjustment_reasons_update"];
        trace?: never;
    };
    "/api/v1/adjustments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["adjustments_list"];
        put?: never;
        post: operations["adjustments_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/adjustments/{adjustment_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["adjustments_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/adjustments/{adjustment_id}/post": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["adjustments_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/approvals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description `approvals.create`. Outside the request transaction (see urls.py): a wrong manager PIN
         *     must stay counted toward that manager's lockout (D-043).
         */
        post: operations["approvals_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/approvals/managers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["approvals_managers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/attribute-definitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["attribute_definitions_list"];
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["attribute_definitions_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/attribute-definitions/{obj_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        delete: operations["attribute_definitions_delete"];
        options?: never;
        head?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        patch: operations["attribute_definitions_update"];
        trace?: never;
    };
    "/api/v1/audit-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description `audit_logs`: the shop's audit trail, newest first. Read only; RLS keeps it to the
         *     session's shop. The rows live in the `audit` app, read through `audit.selectors`.
         */
        get: operations["audit_logs_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/change-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Set a new password; other sessions of the user end */
        post: operations["auth_change_password"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/context": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Choose the shop, branch and register; rotates the session token */
        post: operations["auth_context"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/device/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Which register, branch and shop this device belongs to */
        post: operations["auth_device_check"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in with phone or email and password
         * @description `auth.login`. Not inside the request transaction (see urls.py): a wrong password must be
         *     counted even though the request fails.
         */
        post: operations["auth_login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** End this session */
        post: operations["auth_logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** End every session of this user */
        post: operations["auth_logout_all"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The signed-in user and the chosen context */
        get: operations["auth_me"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/memberships": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Shops, branches and registers the user may choose */
        get: operations["auth_memberships"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/pin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Set your own PIN for this shop */
        put: operations["auth_set_pin"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/pin-login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in with a PIN on a registered terminal; the context is the device's register
         * @description `auth.pin_login`. Outside the request transaction (see urls.py): wrong PINs are counted.
         */
        post: operations["auth_pin_login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/terminal/staff": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Members who can sign in at this register with a PIN */
        get: operations["auth_terminal_staff"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/verify-pin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check the member's PIN to unlock the screen
         * @description `auth.verify_pin` (the screen lock). Outside the request transaction: wrong PINs count.
         */
        post: operations["auth_verify_pin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/barcodes/{barcode_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        delete: operations["barcodes_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/branch-variants": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["branch_variants_list"];
        put: operations["branch_variants_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/branches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["branches_list"];
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["branches_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/branches/{branch_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        patch: operations["branches_update"];
        trace?: never;
    };
    "/api/v1/brands": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["brands_list"];
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["brands_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/brands/{obj_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        delete: operations["brands_delete"];
        options?: never;
        head?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        patch: operations["brands_update"];
        trace?: never;
    };
    "/api/v1/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["categories_list"];
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["categories_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/categories/{obj_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        delete: operations["categories_delete"];
        options?: never;
        head?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        patch: operations["categories_update"];
        trace?: never;
    };
    "/api/v1/conversions/{conversion_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        delete: operations["conversions_delete"];
        options?: never;
        head?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        patch: operations["conversions_update"];
        trace?: never;
    };
    "/api/v1/counts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["counts_list"];
        put?: never;
        post: operations["counts_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/counts/{count_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["counts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/counts/{count_id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["counts_complete"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/counts/{count_id}/items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["counts_items_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/coupons": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["coupons_list"];
        put?: never;
        post: operations["coupons_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/coupons/{coupon_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["coupons_get"];
        put?: never;
        post?: never;
        /** @description Deactivates the coupon; its redemptions stay. */
        delete: operations["coupons_delete"];
        options?: never;
        head?: never;
        /** @description Only the fields sent change. A used coupon keeps its code and promotion. */
        patch: operations["coupons_update"];
        trace?: never;
    };
    "/api/v1/coupons/{coupon_id}/redemptions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["coupons_redemptions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/coupons/validate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description Checks a code before the sale, at the session's branch. An unusable code answers `valid: false` with its `reason_code`; the sale itself refuses it with `COUPON_INVALID`. */
        post: operations["coupons_validate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customer-groups": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Reads need customer.view, changes customer.manage. */
        get: operations["customer_groups_list"];
        put?: never;
        /** @description Reads need customer.view, changes customer.manage. */
        post: operations["customer_groups_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customer-groups/{group_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Reads need customer.view, changes customer.manage. */
        get: operations["customer_groups_get"];
        put?: never;
        post?: never;
        /** @description Reads need customer.view, changes customer.manage. */
        delete: operations["customer_groups_delete"];
        options?: never;
        head?: never;
        /** @description Reads need customer.view, changes customer.manage. */
        patch: operations["customer_groups_update"];
        trace?: never;
    };
    "/api/v1/customer-groups/{group_id}/prices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Reads need customer.view, changes customer.manage. */
        get: operations["customer_groups_prices_get"];
        /** @description Reads need customer.view, changes customer.manage. */
        put: operations["customer_groups_prices_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["customers_list"];
        put?: never;
        post: operations["customers_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers/{customer_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["customers_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["customers_update"];
        trace?: never;
    };
    "/api/v1/customers/{customer_id}/anonymize": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["customers_anonymize"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers/{customer_id}/due-collections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["due_collections_list"];
        put?: never;
        /**
         * @description A customer pays off due at the counter, on the cashier's open shift on this register
         *     (D-038): a cash collection counts in the shift's expected cash.
         */
        post: operations["due_collections_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers/{customer_id}/ledger": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["customers_ledger"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers/{customer_id}/loyalty": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["customers_loyalty"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers/{customer_id}/loyalty-adjustments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["customers_loyalty_adjust"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers/{customer_id}/sales": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["customers_sales"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers/dues": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Every customer who owes, oldest due first, in one page (`next` is null). */
        get: operations["customers_dues"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/customers/lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description The till's customer box: an exact phone, or a few matches by name or phone. */
        get: operations["customers_lookup"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/expense-categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["expense_categories_list"];
        put?: never;
        post: operations["expense_categories_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/expense-categories/{category_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["expense_categories_delete"];
        options?: never;
        head?: never;
        patch: operations["expense_categories_update"];
        trace?: never;
    };
    "/api/v1/expenses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["expenses_list"];
        put?: never;
        post: operations["expenses_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/expenses/{expense_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["expenses_get"];
        put?: never;
        post?: never;
        delete: operations["expenses_delete"];
        options?: never;
        head?: never;
        patch: operations["expenses_update"];
        trace?: never;
    };
    "/api/v1/gift-cards": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["gift_cards_list"];
        put?: never;
        post: operations["gift_cards_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/gift-cards/{card_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["gift_cards_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["gift_cards_update"];
        trace?: never;
    };
    "/api/v1/gift-cards/by-code/{code}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["gift_cards_by_code"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/goods-receipts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["goods_receipts_list"];
        put?: never;
        post: operations["goods_receipts_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/goods-receipts/{receipt_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["goods_receipts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/health/live": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The process is up */
        get: operations["health_live"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/health/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The API can serve requests (database reachable) */
        get: operations["health_ready"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/jobs/{job_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["jobs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/labels": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description `labels.data` (FR-PR-03, D-065): what barcode labels print, in the order asked, each
         *     variant repeated `copies` times. The frontend draws the labels as a PDF.
         */
        get: operations["labels_data"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/members": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["members_list"];
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["members_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/members/{member_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["members_get"];
        put?: never;
        post?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        delete: operations["members_delete"];
        options?: never;
        head?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        patch: operations["members_update"];
        trace?: never;
    };
    "/api/v1/members/{member_id}/pin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        put: operations["members_set_pin"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/members/{member_id}/reset-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["members_reset_password"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/members/{member_id}/unlock-pin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["members_unlock_pin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["notifications_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/{notification_id}/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["notifications_read"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/read-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["notifications_read_all"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/unread-count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["notifications_unread_count"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/payment-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["payment_methods_list"];
        put?: never;
        post: operations["payment_methods_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/payment-methods/{method_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["payment_methods_update"];
        trace?: never;
    };
    "/api/v1/payments/{payment_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["payments_update"];
        trace?: never;
    };
    "/api/v1/permissions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["permissions_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/platform/shop-types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Shop-type presets */
        get: operations["platform_shop_types_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/platform/shop-types/{shop_type_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change a preset; it applies to shops created afterwards */
        patch: operations["platform_shop_types_update"];
        trace?: never;
    };
    "/api/v1/platform/shops": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** All shops */
        get: operations["platform_shops_list"];
        put?: never;
        /** Create a shop with its first owner */
        post: operations["platform_shops_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/platform/shops/{shop_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One shop */
        get: operations["platform_shops_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change a shop's details */
        patch: operations["platform_shops_update"];
        trace?: never;
    };
    "/api/v1/platform/shops/{shop_id}/owners": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add an owner to a shop (an existing user, or a new one) */
        post: operations["platform_shops_add_owner"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/platform/shops/{shop_id}/reactivate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reactivate a suspended shop */
        post: operations["platform_shops_reactivate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/platform/shops/{shop_id}/suspend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Suspend a shop; its members' sessions end on their next request */
        post: operations["platform_shops_suspend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/platform/users/reset-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Give a user a one-time password; their sessions end (D-063) */
        post: operations["platform_users_reset_password"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/platform/users/unlock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Clear a user's password lockout (D-043) */
        post: operations["platform_users_unlock"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["products_list"];
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["products_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products/{product_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["products_get"];
        put?: never;
        post?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        delete: operations["products_delete"];
        options?: never;
        head?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        patch: operations["products_update"];
        trace?: never;
    };
    "/api/v1/products/{product_id}/image": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        put: operations["products_image"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products/{product_id}/variants": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["variants_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["products_export"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["products_import"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/products/import-template": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["products_import_template"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/promotions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["promotions_list"];
        put?: never;
        post: operations["promotions_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/promotions/{promotion_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["promotions_get"];
        put?: never;
        post?: never;
        /** @description Deactivates the promotion; it is kept for the sales it was applied to. */
        delete: operations["promotions_delete"];
        options?: never;
        head?: never;
        /** @description Only the fields sent change. `targets`, when sent, replace the old ones. */
        patch: operations["promotions_update"];
        trace?: never;
    };
    "/api/v1/promotions/active": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description The automatic offers on now at the branch, in the order they apply. Coupon offers are left out: they apply only with their code. */
        get: operations["promotions_active"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/purchase-orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["purchase_orders_list"];
        put?: never;
        post: operations["purchase_orders_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/purchase-orders/{order_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["purchase_orders_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["purchase_orders_update"];
        trace?: never;
    };
    "/api/v1/purchase-orders/{order_id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["purchase_orders_cancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/purchase-orders/{order_id}/print": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Printable order data in English (D-040); lines are in the unit ordered. */
        get: operations["purchase_orders_print"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/purchase-orders/{order_id}/send": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["purchase_orders_send"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/purchase-returns": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["purchase_returns_list"];
        put?: never;
        post: operations["purchase_returns_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/purchase-returns/{return_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["purchase_returns_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/receipt-templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["receipt_templates_get"];
        put: operations["receipt_templates_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/receipt-templates/logo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["receipt_templates_logo"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/registers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["registers_list"];
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["registers_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/registers/{register_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        patch: operations["registers_update"];
        trace?: never;
    };
    "/api/v1/registers/{register_id}/rotate-device": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["registers_rotate_device"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/{name}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Takes the same filters as the report it exports, and needs that report's permission too. */
        get: operations["reports_export"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/dashboard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["reports_dashboard"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/dues": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Customers also need customer.view; suppliers need supplier.manage. */
        get: operations["reports_dues"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/expiry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["reports_expiry"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/products/top": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["reports_top_products"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/profit-loss": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["reports_profit_loss"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/sales": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["reports_sales"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/sales/breakdown": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["reports_sales_breakdown"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/stock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["reports_stock"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/vat": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["reports_vat"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/returns": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Newest first. */
        get: operations["returns_list"];
        put?: never;
        /** @description Refunds each line's share of what the sale recorded, VAT and SD included, and gives back what the sale was paid with in proportion (D-103). `RETURN_WINDOW_EXCEEDED` (422) once the shop's return days have passed and no `return_window` approval came with it. */
        post: operations["returns_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/returns/{return_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["returns_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/returns/{return_id}/slip": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["returns_slip"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["roles_list"];
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["roles_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/roles/{role_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["roles_get"];
        put?: never;
        post?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        delete: operations["roles_delete"];
        options?: never;
        head?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        patch: operations["roles_update"];
        trace?: never;
    };
    "/api/v1/sales": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Newest first (by when the bill was started). Held bills have no bill number and no sale time yet. */
        get: operations["sales_list"];
        put?: never;
        post: operations["sales_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sales/{sale_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["sales_get"];
        put: operations["sales_update_held"];
        post?: never;
        delete: operations["sales_discard_held"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sales/{sale_id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["sales_complete"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sales/{sale_id}/receipt": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["receipts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sales/{sale_id}/receipt/printed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["receipts_printed"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sales/{sale_id}/returnable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["sales_returnable"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sales/{sale_id}/void": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["sales_void"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sales/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["sales_preview"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["settings_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        patch: operations["settings_update"];
        trace?: never;
    };
    "/api/v1/settings/modules": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        patch: operations["settings_modules_update"];
        trace?: never;
    };
    "/api/v1/shifts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["shifts_list"];
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["shifts_open"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shifts/{shift_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["shifts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shifts/{shift_id}/cash-movements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["shifts_cash_moves"];
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["shifts_cash_move"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shifts/{shift_id}/close": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["shifts_close"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shifts/{shift_id}/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["shifts_summary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shifts/{shift_id}/z-report": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["shifts_z_report"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shifts/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["shifts_current"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shop": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        get: operations["shop_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        patch: operations["shop_update"];
        trace?: never;
    };
    "/api/v1/shop/terms-acceptance": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description A view whose methods need different permission codes: `codes = {"POST": "x.manage"}`;
         *     a method without a code needs only a shop context.
         */
        post: operations["shop_accept_terms"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock/batches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["stock_batches"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock/levels": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["stock_levels"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock/lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["stock_lookup"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock/movements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["stock_movements"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/stock/opening": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["stock_opening"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/suppliers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["suppliers_list"];
        put?: never;
        post: operations["suppliers_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/suppliers/{supplier_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["suppliers_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["suppliers_update"];
        trace?: never;
    };
    "/api/v1/suppliers/{supplier_id}/ledger": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["suppliers_ledger"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/suppliers/{supplier_id}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["supplier_payments_list"];
        put?: never;
        post: operations["supplier_payments_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tax-rates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["tax_rates_list"];
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["tax_rates_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tax-rates/{obj_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        delete: operations["tax_rates_delete"];
        options?: never;
        head?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        patch: operations["tax_rates_update"];
        trace?: never;
    };
    "/api/v1/units": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["units_list"];
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["units_create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/units/{obj_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        delete: operations["units_delete"];
        options?: never;
        head?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        patch: operations["units_update"];
        trace?: never;
    };
    "/api/v1/variants": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["variants_list"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/variants/{variant_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description GET needs catalog.view, any change catalog.manage. */
        get: operations["variants_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        patch: operations["variants_update"];
        trace?: never;
    };
    "/api/v1/variants/{variant_id}/barcodes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["variants_barcodes_add"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/variants/{variant_id}/barcodes/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["barcodes_generate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/variants/{variant_id}/combo-items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        put: operations["variants_combo_items_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/variants/{variant_id}/conversions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description GET needs catalog.view, any change catalog.manage. */
        post: operations["variants_conversions_add"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/variants/lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * @description The till's search and scan box (FR-S-01): a few sellable variants with everything the
         *     cart needs, priced for this branch and customer.
         */
        get: operations["variants_lookup"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /**
         * @description * `discount_over_limit` - discount_over_limit
         *     * `void_sale` - void_sale
         *     * `return` - return
         *     * `return_window` - return_window
         *     * `credit_limit` - credit_limit
         *     * `stock_adjustment` - stock_adjustment
         *     * `stock_count` - stock_count
         *     * `cash_out` - cash_out
         *     * `payment_failed` - payment_failed
         *     * `supplier_payment` - supplier_payment
         *     * `supplier_overpay` - supplier_overpay
         *     * `purchase_return` - purchase_return
         * @enum {string}
         */
        ActionEnum: "discount_over_limit" | "void_sale" | "return" | "return_window" | "credit_limit" | "stock_adjustment" | "stock_count" | "cash_out" | "payment_failed" | "supplier_payment" | "supplier_overpay" | "purchase_return";
        /**
         * @description * `active` - Active
         *     * `inactive` - Inactive
         * @enum {string}
         */
        ActiveInactiveStatusEnum: "active" | "inactive";
        ActivePromotionOut: {
            /** Format: uuid */
            id: string;
            name: string;
            promo_type: string;
            scope: string;
            /** Format: date-time */
            ends_at: string | null;
        };
        /**
         * @description * `active` - active
         *     * `suspended` - suspended
         * @enum {string}
         */
        ActiveSuspendedStatusEnum: "active" | "suspended";
        AdjustmentIn: {
            /**
             * Format: uuid
             * @description Default: the session's branch
             */
            branch_id?: string;
            /** Format: uuid */
            reason_id: string;
            note?: string;
            items: components["schemas"]["AdjustmentItemIn"][];
        };
        AdjustmentItemIn: {
            /** Format: uuid */
            variant_id: string;
            /** Format: uuid */
            batch_id?: string | null;
            /** Format: decimal */
            quantity_delta: string;
        };
        AdjustmentItemOut: {
            /** Format: uuid */
            id: string;
            variant: components["schemas"]["VariantRef"];
            batch: components["schemas"]["BatchRef"] | null;
            /** Format: decimal */
            quantity_delta: string;
        };
        AdjustmentOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            branch_id: string;
            adjustment_no: string;
            adjustment_type: components["schemas"]["AdjustmentTypeEnum"];
            status: components["schemas"]["AdjustmentOutStatusEnum"];
            reason: components["schemas"]["ReasonOut"] | null;
            note: string;
            created_by: components["schemas"]["UserRef"];
            approved_by: components["schemas"]["UserRef"] | null;
            /** Format: date-time */
            created_at: string;
            /** Format: date-time */
            posted_at: string | null;
            items: components["schemas"]["AdjustmentItemOut"][];
        };
        AdjustmentOutCursorPage: {
            results: components["schemas"]["AdjustmentOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        /**
         * @description * `draft` - draft
         *     * `posted` - posted
         * @enum {string}
         */
        AdjustmentOutStatusEnum: "draft" | "posted";
        /**
         * @description * `adjustment` - adjustment
         *     * `opening` - opening
         * @enum {string}
         */
        AdjustmentTypeEnum: "adjustment" | "opening";
        AnonymizeIn: {
            reason: string;
        };
        ApprovalIn: {
            /** Format: uuid */
            approval_id?: string | null;
        };
        ApprovalOut: {
            /** Format: uuid */
            approval_id: string;
            /** Format: date-time */
            expires_at: string;
        };
        ApprovalRequest: {
            action: components["schemas"]["ActionEnum"];
            /** Format: uuid */
            manager_user_id: string;
            pin: string;
            /** @default  */
            entity_type: string;
            /** Format: uuid */
            entity_id?: string | null;
            /** @default  */
            note: string;
        };
        AttributeIn: {
            key: string;
            label: string;
            label_bn?: string;
            data_type: components["schemas"]["DataTypeEnum"];
            is_required?: boolean;
            options?: string[] | null;
            is_searchable?: boolean;
            sort_order?: number;
        };
        AttributeOut: {
            /** Format: uuid */
            id: string;
            key: string;
            label: string;
            label_bn: string;
            data_type: string;
            is_required: boolean;
            options: string[] | null;
            is_searchable: boolean;
            sort_order: number;
        };
        AttributeOutPage: {
            results: components["schemas"]["AttributeOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        AuditLogOut: {
            /** Format: uuid */
            id: string;
            actor: components["schemas"]["_Actor"];
            action: string;
            entity_type: string;
            /** Format: uuid */
            entity_id: string | null;
            old_data: unknown;
            new_data: unknown;
            ip_address: string;
            /** Format: date-time */
            created_at: string;
        };
        /**
         * @description * `ean13` - ean13
         *     * `code128` - code128
         * @enum {string}
         */
        BarcodeFormatEnum: "ean13" | "code128";
        BarcodeIn: {
            barcode: string;
            /** Format: uuid */
            unit_id?: string | null;
        };
        BarcodeOut: {
            /** Format: uuid */
            id: string;
            barcode: string;
            /** Format: uuid */
            unit_id: string | null;
        };
        BatchOut: {
            /** Format: uuid */
            batch_id: string;
            variant: components["schemas"]["VariantRef"];
            batch_no: string;
            /** Format: date */
            expiry_date: string | null;
            /** Format: decimal */
            quantity: string;
            days_to_expiry: number | null;
        };
        BatchRef: {
            /** Format: uuid */
            id: string;
            batch_no: string;
            /** Format: date */
            expiry_date: string | null;
        };
        BranchIn: {
            code: string;
            name: string;
            address?: string;
            phone?: string;
            bin_number?: string;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        BranchOut: {
            /** Format: uuid */
            id: string;
            code: string;
            name: string;
            address: string;
            phone: string;
            bin_number: string;
            status: string;
        };
        BranchOutPage: {
            results: components["schemas"]["BranchOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        BranchVariantIn: {
            /** Format: uuid */
            branch_id: string;
            /** Format: uuid */
            variant_id: string;
            /**
             * Format: decimal
             * @description Null = use the default price
             */
            sale_price?: string | null;
            /** Format: decimal */
            min_stock?: string;
            is_active?: boolean;
        };
        BranchVariantOut: {
            /** Format: uuid */
            variant_id: string;
            /** Format: uuid */
            branch_id: string;
            /** Format: decimal */
            sale_price: string | null;
            /** Format: decimal */
            min_stock: string;
            is_active: boolean;
        };
        BranchVariantOutCursorPage: {
            results: components["schemas"]["BranchVariantOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        BrandIn: {
            name: string;
        };
        BrandOut: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        BrandOutPage: {
            results: components["schemas"]["BrandOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        BreakdownOut: {
            by: string;
            scope: components["schemas"]["ScopeEnum"];
            rows: components["schemas"]["BreakdownRow"][];
            totals: components["schemas"]["BreakdownTotals"];
        };
        BreakdownRow: {
            /** @description Variant, category, user, branch or payment method id */
            key: string | null;
            label: string;
            /** @description SKU, branch code or payment method code; empty otherwise */
            code: string;
            /** @description Bills with this row in them */
            bills: number;
            /**
             * Format: decimal
             * @description Base quantity sold; null by payment method
             */
            quantity: string | null;
            /**
             * Format: decimal
             * @description Line totals (product, category), bill totals (cashier, branch) or money taken (payment method)
             */
            sales_total: string;
            /**
             * Format: decimal
             * @description Null by payment method
             */
            discount_total: string | null;
            /**
             * Format: decimal
             * @description Without VAT and SD, less cost (D-100); null without report.profit and by payment method
             */
            profit: string | null;
        };
        BreakdownTotals: {
            /** Format: decimal */
            quantity: string | null;
            /** Format: decimal */
            sales_total: string;
            /** Format: decimal */
            discount_total: string | null;
            /** Format: decimal */
            profit: string | null;
        };
        BuyerIn: {
            name?: string;
            address?: string;
            bin?: string;
        };
        BuyerOut: {
            name: string;
            address: string;
            bin: string;
        };
        CashMoveOut: {
            /** Format: uuid */
            id: string;
            direction: string;
            /** Format: decimal */
            amount: string;
            reason: string;
            /** Format: date-time */
            created_at: string;
        };
        CashMoveRequest: {
            direction: components["schemas"]["DirectionEnum"];
            /** Format: decimal */
            amount: string;
            reason: string;
            /** Format: uuid */
            approval_id?: string | null;
        };
        CategoryIn: {
            /** Format: uuid */
            parent_id?: string | null;
            name: string;
            name_bn?: string;
            sort_order?: number;
        };
        CategoryOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            parent_id: string | null;
            name: string;
            name_bn: string;
            sort_order: number;
        };
        CategoryOutPage: {
            results: components["schemas"]["CategoryOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        ChangePasswordRequest: {
            current_password: string;
            new_password: string;
        };
        /**
         * @description * `cash` - cash
         *     * `card` - card
         *     * `bkash` - bkash
         *     * `nagad` - nagad
         *     * `rocket` - rocket
         *     * `credit` - credit
         *     * `gift_card` - gift_card
         *     * `loyalty` - loyalty
         *     * `store_credit` - store_credit
         * @enum {string}
         */
        CodeEnum: "cash" | "card" | "bkash" | "nagad" | "rocket" | "credit" | "gift_card" | "loyalty" | "store_credit";
        ComboItemIn: {
            /** Format: uuid */
            component_variant_id: string;
            /** Format: decimal */
            quantity: string;
        };
        ComboItemOut: {
            /** Format: uuid */
            component_variant_id: string;
            /** Format: decimal */
            quantity: string;
        };
        ComboItemsIn: {
            items: components["schemas"]["ComboItemIn"][];
        };
        ComboItemsOut: {
            items: components["schemas"]["ComboItemOut"][];
        };
        ContextOut: {
            shop: components["schemas"]["_ContextShop"];
            branch: components["schemas"]["_IdName"] | null;
            register: components["schemas"]["_IdName"] | null;
            role: components["schemas"]["_ContextRole"];
            permissions: string[];
            /** Format: uuid */
            open_shift_id: string | null;
        };
        ContextRequest: {
            /** Format: uuid */
            membership_id: string;
            /** Format: uuid */
            branch_id: string;
            /** Format: uuid */
            register_id?: string | null;
        };
        ConversionIn: {
            /** Format: uuid */
            unit_id: string;
            /** Format: decimal */
            factor_to_base: string;
            /** Format: decimal */
            sale_price?: string | null;
        };
        ConversionOut: {
            /** Format: uuid */
            id: string;
            unit: components["schemas"]["_UnitRef"];
            /** Format: decimal */
            factor_to_base: string;
            /** Format: decimal */
            sale_price: string | null;
        };
        CountIn: {
            /**
             * Format: uuid
             * @description Default: the session's branch
             */
            branch_id?: string;
            /**
             * Format: uuid
             * @description Count only this category
             */
            category_id?: string;
        };
        CountItemOut: {
            /** Format: uuid */
            id: string;
            variant: components["schemas"]["VariantRef"];
            batch: components["schemas"]["BatchRef"] | null;
            /** Format: decimal */
            system_qty: string;
            /** Format: decimal */
            counted_qty: string | null;
        };
        CountOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            branch_id: string;
            status: components["schemas"]["CountOutStatusEnum"];
            started_by: components["schemas"]["UserRef"];
            /** Format: date-time */
            started_at: string;
            /** Format: date-time */
            completed_at: string | null;
            items: components["schemas"]["CountItemOut"][];
        };
        CountOutCursorPage: {
            results: components["schemas"]["CountOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        /**
         * @description * `in_progress` - in_progress
         *     * `completed` - completed
         * @enum {string}
         */
        CountOutStatusEnum: "in_progress" | "completed";
        CountedIn: {
            /** Format: uuid */
            item_id: string;
            /** Format: decimal */
            counted_qty: string;
        };
        CountedItemsIn: {
            items: components["schemas"]["CountedIn"][];
        };
        CouponIn: {
            /** Format: uuid */
            promotion_id: string;
            /** @description Stored upper-case */
            code: string;
            usage_limit?: number | null;
            per_customer_limit?: number | null;
            /** Format: date-time */
            valid_from?: string | null;
            /** Format: date-time */
            expires_at?: string | null;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        CouponOut: {
            /** Format: uuid */
            id: string;
            promotion: components["schemas"]["NamedRef"];
            code: string;
            usage_limit: number | null;
            per_customer_limit: number | null;
            used_count: number;
            /** Format: date-time */
            valid_from: string | null;
            /** Format: date-time */
            expires_at: string | null;
            status: string;
            /** Format: date-time */
            created_at: string;
        };
        CouponOutCursorPage: {
            results: components["schemas"]["CouponOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        CurrentShiftOut: {
            shift: components["schemas"]["ShiftOut"] | null;
        };
        CustomerGroupIn: {
            name: string;
            /** Format: decimal */
            discount_percent?: string;
        };
        CustomerGroupOut: {
            /** Format: uuid */
            id: string;
            name: string;
            /** Format: decimal */
            discount_percent: string;
        };
        CustomerGroupOutPage: {
            results: components["schemas"]["CustomerGroupOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        CustomerIn: {
            /** Format: uuid */
            customer_group_id?: string | null;
            name: string;
            phone: string;
            email?: string;
            address?: string;
            /** Format: date */
            birthday?: string | null;
            /** Format: decimal */
            credit_limit?: string;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        CustomerLookupOut: {
            /** Format: uuid */
            id: string;
            name: string;
            phone: string;
            group: components["schemas"]["CustomerRef"] | null;
            loyalty_points: number;
            /** Format: decimal */
            due_balance: string;
            /** Format: decimal */
            store_credit_balance: string;
            /** Format: decimal */
            credit_limit: string;
        };
        CustomerOut: {
            /** Format: uuid */
            id: string;
            name: string;
            phone: string;
            email: string;
            address: string;
            /** Format: date */
            birthday: string | null;
            group: components["schemas"]["CustomerRef"] | null;
            /** Format: decimal */
            credit_limit: string;
            /** Format: decimal */
            due_balance: string;
            /** Format: decimal */
            store_credit_balance: string;
            loyalty_points: number;
            status: string;
            /** Format: date-time */
            created_at: string;
        };
        CustomerOutCursorPage: {
            results: components["schemas"]["CustomerOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        CustomerRef: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        DashboardOut: {
            /** Format: date */
            date: string;
            /**
             * @description own: only your sales (no sale.view_all)
             *
             *     * `all` - all
             *     * `own` - own
             */
            scope: components["schemas"]["ScopeEnum"];
            /** Format: decimal */
            sales_total: string;
            bills_count: number;
            /** Format: decimal */
            average_bill: string;
            /**
             * Format: decimal
             * @description Null without report.profit
             */
            profit: string | null;
            sales_by_hour: components["schemas"]["HourTotal"][];
            payment_split: components["schemas"]["MethodAmount"][];
            /** @description Empty without stock.view */
            low_stock: components["schemas"]["LowStockRow"][];
            /** @description Empty without shift.view_all */
            open_shifts: components["schemas"]["OpenShiftOut"][];
        };
        DashboardVariant: {
            /** Format: uuid */
            id: string;
            sku: string;
            name: string;
            product_name: string;
            unit_code: string;
        };
        /**
         * @description * `text` - Text
         *     * `number` - Number
         *     * `date` - Date
         *     * `bool` - Yes or no
         *     * `select` - Choice
         * @enum {string}
         */
        DataTypeEnum: "text" | "number" | "date" | "bool" | "select";
        DeviceCheckResponse: {
            register: components["schemas"]["_IdName"];
            branch: components["schemas"]["_IdName"];
            shop: components["schemas"]["_IdName"];
        };
        DeviceCodeOut: {
            /** @description Shown once; the old code stops working */
            device_code: string;
        };
        /**
         * @description * `in` - In
         *     * `out` - Out
         * @enum {string}
         */
        DirectionEnum: "in" | "out";
        DiscountIn: {
            type: components["schemas"]["TypeEnum"];
            /** Format: decimal */
            value: string;
        };
        DueCollectionCreated: {
            /** Format: uuid */
            id: string;
            /** Format: decimal */
            amount: string;
            /** Format: decimal */
            due_balance_after: string;
        };
        DueCollectionIn: {
            client_request_id: string;
            /** Format: decimal */
            amount: string;
            /**
             * Format: uuid
             * @description Cash, card or MFS
             */
            payment_method_id: string;
            /** @description Card or MFS */
            transaction_ref?: string;
        };
        DueCollectionOut: {
            /** Format: uuid */
            id: string;
            /** Format: decimal */
            amount: string;
            /** @description The payment method's code */
            method: string;
            received_by: components["schemas"]["CustomerRef"];
            /** Format: date-time */
            received_at: string;
        };
        DueCollectionOutCursorPage: {
            results: components["schemas"]["DueCollectionOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        DueOut: {
            customer: components["schemas"]["CustomerLookupOut"];
            /** Format: decimal */
            due_balance: string;
            /** Format: date */
            oldest_due_date: string | null;
            days_overdue: number;
        };
        DueOutCursorPage: {
            results: components["schemas"]["DueOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        DueRow: {
            party: components["schemas"]["Party"];
            /** Format: decimal */
            balance: string;
            /**
             * Format: date
             * @description Day of the oldest amount still unpaid
             */
            oldest_date: string | null;
        };
        DuesOut: {
            type: string;
            /** Format: date */
            as_of: string;
            rows: components["schemas"]["DueRow"][];
            /** Format: decimal */
            total: string;
        };
        /**
         * @description The new bill of an exchange: a `sales.create` body. It is always completed, and is paid
         *     first with the return's refund.
         */
        ExchangeSaleIn: {
            lines: components["schemas"]["SaleLineIn"][];
            /** Format: uuid */
            customer_id?: string | null;
            coupon_code?: string;
            bill_discount?: components["schemas"]["DiscountIn"] | null;
            client_request_id: string;
            /** @default completed */
            status: components["schemas"]["ExchangeSaleInStatusEnum"];
            buyer?: components["schemas"]["BuyerIn"] | null;
            payments?: components["schemas"]["PaymentIn"][];
            note?: string;
            /**
             * Format: uuid
             * @description When a discount is over the role's limit, or else when credit is over the customer's limit (credit_limit)
             */
            approval_id?: string | null;
        };
        /**
         * @description * `completed` - completed
         * @enum {string}
         */
        ExchangeSaleInStatusEnum: "completed";
        ExpenseCategoryIn: {
            name: string;
            name_bn?: string;
        };
        ExpenseCategoryOut: {
            /** Format: uuid */
            id: string;
            name: string;
            name_bn: string;
        };
        ExpenseCategoryOutPage: {
            results: components["schemas"]["ExpenseCategoryOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        ExpenseIn: {
            /** Format: uuid */
            branch_id: string;
            /** Format: uuid */
            expense_category_id: string;
            /** Format: decimal */
            amount: string;
            /** Format: date */
            expense_date: string;
            /** Format: uuid */
            payment_method_id: string;
            /**
             * @description Cash from your open shift's drawer; counts in its expected cash (D-038)
             * @default false
             */
            from_drawer: boolean;
            note?: string;
        };
        ExpenseLine: {
            /** Format: uuid */
            category_id: string;
            category: string;
            /** Format: decimal */
            amount: string;
        };
        ExpenseOut: {
            /** Format: uuid */
            id: string;
            branch: components["schemas"]["Ref"];
            category: components["schemas"]["Ref"];
            /** Format: decimal */
            amount: string;
            /** Format: date */
            expense_date: string;
            /** @description The method's code */
            payment_method: string;
            from_drawer: boolean;
            /** Format: uuid */
            shift_id: string | null;
            note: string;
            created_by: components["schemas"]["Ref"];
            /** Format: date-time */
            created_at: string;
        };
        ExpenseOutCursorPage: {
            results: components["schemas"]["ExpenseOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        ExpiryRow: {
            /** Format: uuid */
            branch_id: string;
            variant: components["schemas"]["DashboardVariant"];
            batch_no: string;
            /** Format: date */
            expiry_date: string;
            /** @description Below zero once expired */
            days_to_expiry: number;
            /** Format: decimal */
            quantity: string;
            /**
             * Format: decimal
             * @description product.cost.view
             */
            value: string | null;
        };
        /**
         * @description * `expired` - expired
         *     * `expiring` - expiring
         *     * `ok` - ok
         * @enum {string}
         */
        ExpiryStatusEnum: "expired" | "expiring" | "ok";
        FailedPaymentOut: {
            /** Format: uuid */
            id: string;
            /** @description The method's code */
            method: string;
            direction: string;
            /** Format: decimal */
            amount: string;
            /** Format: decimal */
            tendered: string | null;
            transaction_ref: string;
            verification_status: string;
            /** Format: date-time */
            paid_at: string;
            /** Format: uuid */
            sale_id: string | null;
            /** Format: date-time */
            failed_at: string | null;
            failure_reason: string;
        };
        GRIn: {
            client_request_id: string;
            /** Format: uuid */
            supplier_id: string;
            /** Format: uuid */
            purchase_order_id?: string | null;
            supplier_invoice_no?: string;
            /** Format: date-time */
            received_at?: string | null;
            /** Format: decimal */
            discount_total?: string;
            /** Format: decimal */
            sd_total?: string;
            /** Format: decimal */
            vat_total?: string;
            items: components["schemas"]["GRItemIn"][];
        };
        GRItemIn: {
            /** Format: uuid */
            variant_id: string;
            /** Format: uuid */
            unit_id: string;
            /** Format: decimal */
            quantity: string;
            /** Format: decimal */
            unit_cost: string;
            /** Format: uuid */
            purchase_order_item_id?: string | null;
            batch_no?: string;
            /** Format: date */
            expiry_date?: string | null;
            /** Format: date */
            manufactured_date?: string | null;
        };
        GRItemOut: {
            /** Format: uuid */
            id: string;
            variant: components["schemas"]["PurchaseVariantRef"];
            unit: components["schemas"]["PurchaseUnitRef"];
            /** Format: uuid */
            purchase_order_item_id: string | null;
            /** Format: uuid */
            batch_id: string | null;
            batch_no: string;
            /** Format: date */
            expiry_date: string | null;
            /** Format: decimal */
            quantity: string;
            /** Format: decimal */
            base_quantity: string;
            /** Format: decimal */
            unit_cost: string;
            /** Format: decimal */
            line_total: string;
            /**
             * Format: decimal
             * @description Cost per base unit after discount, SD, VAT
             */
            landed_unit_cost: string;
        };
        GROut: {
            /** Format: uuid */
            id: string;
            receipt_no: string;
            branch: components["schemas"]["PurchaseRef"];
            supplier: components["schemas"]["PurchaseRef"];
            /** Format: uuid */
            purchase_order_id: string | null;
            supplier_invoice_no: string;
            /** Format: decimal */
            subtotal: string;
            /** Format: decimal */
            discount_total: string;
            /** Format: decimal */
            sd_total: string;
            /** Format: decimal */
            vat_total: string;
            /** Format: decimal */
            total: string;
            received_by: components["schemas"]["PurchaseRef"];
            /** Format: date-time */
            received_at: string;
            items: components["schemas"]["GRItemOut"][];
        };
        GROutCursorPage: {
            results: components["schemas"]["GROut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        GeneratedBarcodeOut: {
            barcode: string;
        };
        GiftCardByCodeOut: {
            /** Format: uuid */
            id: string;
            /** Format: decimal */
            balance: string;
            /** Format: date */
            expires_at: string | null;
            status: string;
        };
        GiftCardDetailOut: {
            /** Format: uuid */
            id: string;
            code: string;
            customer: components["schemas"]["CustomerRef"] | null;
            /** Format: decimal */
            initial_value: string;
            /** Format: decimal */
            balance: string;
            /** Format: date */
            expires_at: string | null;
            /** @description An active card past its date shows as expired */
            status: string;
            /** Format: date-time */
            created_at: string;
            transactions: components["schemas"]["GiftCardTxnOut"][];
        };
        GiftCardIn: {
            code?: string;
            /** Format: decimal */
            initial_value: string;
            /** Format: uuid */
            customer_id?: string | null;
            /** Format: date */
            expires_at?: string | null;
        };
        GiftCardOut: {
            /** Format: uuid */
            id: string;
            code: string;
            customer: components["schemas"]["CustomerRef"] | null;
            /** Format: decimal */
            initial_value: string;
            /** Format: decimal */
            balance: string;
            /** Format: date */
            expires_at: string | null;
            /** @description An active card past its date shows as expired */
            status: string;
            /** Format: date-time */
            created_at: string;
        };
        GiftCardOutCursorPage: {
            results: components["schemas"]["GiftCardOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        /**
         * @description * `cancelled` - cancelled
         * @enum {string}
         */
        GiftCardPatchStatusEnum: "cancelled";
        GiftCardTxnOut: {
            /** Format: uuid */
            id: string;
            entry_type: string;
            /** Format: decimal */
            amount_delta: string;
            /** Format: decimal */
            balance_after: string;
            /** Format: uuid */
            sale_id: string | null;
            /** Format: date-time */
            created_at: string;
        };
        Grant: {
            code: string;
            /** @default false */
            requires_approval: boolean;
        };
        GroupPriceIn: {
            /** Format: uuid */
            variant_id: string;
            /** Format: decimal */
            price: string;
        };
        GroupPriceOut: {
            variant: components["schemas"]["GroupPriceVariantOut"];
            /** Format: decimal */
            price: string;
        };
        GroupPriceVariantOut: {
            /** Format: uuid */
            id: string;
            sku: string;
            name: string;
            /** Format: uuid */
            product_id: string;
            product_name: string;
        };
        GroupPricesIn: {
            prices: components["schemas"]["GroupPriceIn"][];
        };
        GroupPricesOut: {
            prices: components["schemas"]["GroupPriceOut"][];
        };
        HealthLive: {
            status: string;
        };
        HealthReady: {
            status: string;
            database: string;
        };
        HourTotal: {
            /** @description 0 to 23, shop time zone */
            hour: number;
            /** Format: decimal */
            total: string;
        };
        ImageIn: {
            /**
             * Format: uri
             * @description PNG or JPEG, up to 2 MB
             */
            file: string;
        };
        ImageOut: {
            /** @description Signed URL, valid for a few minutes (D-036) */
            image_url: string;
        };
        ImportErrorOut: {
            /** @description Row number in the file; 1 is the header */
            row: number;
            field: string;
            message: string;
        };
        ImportIn: {
            /**
             * Format: uri
             * @description CSV (UTF-8) or Excel (.xlsx), up to 5,000 rows
             */
            file: string;
            mode: components["schemas"]["ModeEnum"];
        };
        ImportOut: {
            rows_total: number;
            /** @description dry_run only */
            rows_ok?: number;
            /** @description apply only */
            rows_created?: number;
            /** @description apply only */
            rows_updated?: number;
            errors: components["schemas"]["ImportErrorOut"][];
        };
        /**
         * @description * `good` - good
         *     * `damaged` - damaged
         * @enum {string}
         */
        ItemConditionEnum: "good" | "damaged";
        JobOut: {
            /** Format: uuid */
            id: string;
            /** @description shop_export or product_import */
            type: string;
            /** @description queued, running, done or failed */
            status: string;
            progress: number;
            /** @description Short-lived signed URL */
            result_url: string | null;
            errors: unknown;
            /** Format: date-time */
            created_at: string;
            /** Format: date-time */
            finished_at: string | null;
        };
        /**
         * @description * `sale` - sale
         *     * `return` - return
         * @enum {string}
         */
        KindEnum: "sale" | "return";
        LabelOut: {
            /** Format: uuid */
            variant_id: string;
            name: string;
            name_bn: string;
            sku: string;
            /** @description Null when the item has none */
            barcode: string | null;
            /**
             * @description How to draw the barcode
             *
             *     * `ean13` - ean13
             *     * `code128` - code128
             */
            barcode_format: (components["schemas"]["BarcodeFormatEnum"] | components["schemas"]["NullEnum"]) | null;
            /**
             * Format: decimal
             * @description The session branch's price
             */
            price: string;
        };
        /**
         * @description * `bn` - bn
         *     * `en` - en
         * @enum {string}
         */
        LanguageEnum: "bn" | "en";
        LedgerOut: {
            /** Format: uuid */
            id: string;
            balance_type: string;
            entry_type: string;
            /** Format: decimal */
            amount: string;
            /** Format: decimal */
            balance_after: string;
            /** Format: uuid */
            sale_id: string | null;
            note: string;
            /** Format: date-time */
            created_at: string;
        };
        LedgerOutCursorPage: {
            results: components["schemas"]["LedgerOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        /**
         * @description * `branch` - branch
         *     * `shop` - shop
         *     * `default` - default
         * @enum {string}
         */
        LevelEnum: "branch" | "shop" | "default";
        LevelOut: {
            variant: components["schemas"]["VariantRef"];
            batch: components["schemas"]["BatchRef"] | null;
            /** Format: decimal */
            quantity_on_hand: string;
            /** Format: decimal */
            min_stock: string | null;
            /**
             * Format: decimal
             * @description product.cost.view
             */
            avg_cost: string | null;
            /**
             * Format: decimal
             * @description product.cost.view
             */
            stock_value: string | null;
        };
        LevelOutCursorPage: {
            results: components["schemas"]["LevelOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        LoginRequest: {
            /** @description Phone or email */
            identifier: string;
            password: string;
        };
        LoginResponse: {
            user: components["schemas"]["UserOut"];
            memberships: components["schemas"]["MembershipOut"][];
            needs_context: boolean;
            /** @description Native clients only */
            token?: string;
        };
        LogoIn: {
            /** Format: uri */
            file: string;
            /** Format: uuid */
            branch_id?: string | null;
        };
        LogoOut: {
            logo_url: string;
        };
        LookupBatchOut: {
            /** Format: uuid */
            batch_id: string;
            batch_no: string;
            /** Format: date */
            expiry_date: string | null;
            /** Format: decimal */
            quantity: string;
        };
        LookupOut: {
            /** Format: uuid */
            variant_id: string;
            /** Format: uuid */
            product_id: string;
            name: string;
            name_bn: string;
            sku: string;
            option_values: {
                [key: string]: string;
            };
            unit: components["schemas"]["LookupUnitOut"];
            units: components["schemas"]["LookupPackOut"][];
            /**
             * Format: decimal
             * @description Resolved base-unit price: customer group, then branch, then default
             */
            price: string;
            price_source: components["schemas"]["PriceSourceEnum"];
            tax: components["schemas"]["LookupTaxOut"];
            is_weighted: boolean;
            track_batches: boolean;
            has_expiry: boolean;
            /**
             * Format: decimal
             * @description This branch, base units; null when not tracked
             */
            stock_on_hand: string | null;
            image_url: string | null;
            /**
             * Format: uuid
             * @description Barcode match: the unit it stands for
             */
            barcode_unit_id?: string | null;
            /**
             * Format: decimal
             * @description Scale barcode: decoded quantity
             */
            scale_quantity?: string | null;
        };
        LookupPackOut: {
            /** Format: uuid */
            unit_id: string;
            code: string;
            allows_decimal: boolean;
            /** Format: decimal */
            factor_to_base: string;
            /** @description Decimal string: the pack's own price, or the base price times the factor */
            price: string;
        };
        LookupTaxOut: {
            /** Format: decimal */
            rate_percent: string;
            is_inclusive: boolean;
        };
        LookupUnitOut: {
            /** Format: uuid */
            id: string;
            code: string;
            allows_decimal: boolean;
        };
        LowStockRow: {
            /** Format: uuid */
            branch_id: string;
            variant: components["schemas"]["DashboardVariant"];
            /** Format: decimal */
            quantity: string;
            /** Format: decimal */
            min_stock: string;
        };
        LoyaltyAdjustIn: {
            points_delta: number;
            reason: string;
        };
        LoyaltyAdjustOut: {
            loyalty_points: number;
        };
        LoyaltyOut: {
            /** Format: uuid */
            id: string;
            entry_type: string;
            points_delta: number;
            balance_after: number;
            /** Format: uuid */
            sale_id: string | null;
            note: string;
            /** Format: date-time */
            created_at: string;
        };
        LoyaltyOutCursorPage: {
            results: components["schemas"]["LoyaltyOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        LoyaltyRule: {
            /**
             * Format: decimal
             * @description Taka paid for one point (default 100.00, D-050)
             */
            points_per_amount: string;
            /**
             * Format: decimal
             * @description Taka one point is worth when paying (default 1.00)
             */
            point_value: string;
        };
        ManagerOut: {
            /** Format: uuid */
            user_id: string;
            full_name: string;
        };
        MeResponse: {
            user: components["schemas"]["UserOut"];
            context: components["schemas"]["ContextOut"] | null;
            /** @description Only from auth.context, for native clients */
            token?: string;
        };
        MemberCreate: {
            full_name: string;
            phone: string;
            /** Format: email */
            email?: string | null;
            /**
             * @description Needed only for a new account; an existing account keeps its password.
             * @default
             */
            password: string;
            /** Format: uuid */
            role_id: string;
            /** @default false */
            all_branches: boolean;
            branch_ids?: string[];
            pin?: string;
        };
        MemberOut: {
            /** Format: uuid */
            id: string;
            user: components["schemas"]["_MemberUser"];
            role: components["schemas"]["_Ref"];
            all_branches: boolean;
            branches: components["schemas"]["_Ref"][];
            status: string;
            has_pin: boolean;
            /** Format: date-time */
            pin_locked_until: string | null;
            /** Format: date-time */
            joined_at: string;
        };
        MemberOutCursorPage: {
            results: components["schemas"]["MemberOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        MemberPin: {
            /** @description 4 to 6 digits */
            pin: string;
        };
        MembershipOut: {
            /** Format: uuid */
            membership_id: string;
            shop: components["schemas"]["_ShopRef"];
            role: components["schemas"]["_IdName"];
            all_branches: boolean;
            branches: components["schemas"]["_IdName"][];
            registers: components["schemas"]["_RegisterRef"][];
        };
        MethodAmount: {
            method: string;
            /** Format: decimal */
            amount: string;
        };
        MismatchOut: {
            variant: components["schemas"]["DashboardVariant"];
            /**
             * Format: decimal
             * @description Base quantity on the bills
             */
            sold: string;
            /**
             * Format: decimal
             * @description Base quantity the stock ledger moved
             */
            stock_out: string;
        };
        /**
         * @description * `dry_run` - Check only
         *     * `apply` - Import
         * @enum {string}
         */
        ModeEnum: "dry_run" | "apply";
        Modules: {
            batch_expiry?: boolean;
            variants?: boolean;
            weighted?: boolean;
            combos?: boolean;
            credit_sales?: boolean;
            loyalty?: boolean;
        };
        MovementOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            branch_id: string;
            variant: components["schemas"]["VariantRef"];
            batch: components["schemas"]["BatchRef"] | null;
            movement_type: string;
            /** Format: decimal */
            quantity_delta: string;
            /**
             * Format: decimal
             * @description product.cost.view
             */
            unit_cost: string | null;
            reference_type: string;
            /** Format: uuid */
            reference_id: string | null;
            created_by: components["schemas"]["UserRef"];
            /** Format: date-time */
            created_at: string;
        };
        MovementOutCursorPage: {
            results: components["schemas"]["MovementOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        NamedRef: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        NotificationOut: {
            /** Format: uuid */
            id: string;
            notification_type: string;
            title: string;
            message: string;
            /** Format: uuid */
            branch_id: string | null;
            entity_type: string;
            /** Format: uuid */
            entity_id: string | null;
            is_read: boolean;
            /** Format: date-time */
            read_at: string | null;
            /** Format: date-time */
            created_at: string;
        };
        NotificationOutCursorPage: {
            results: components["schemas"]["NotificationOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        /** @enum {unknown} */
        NullEnum: null;
        OfferOut: {
            /** Format: uuid */
            promotion_id: string;
            name: string;
            /** Format: decimal */
            discount_amount: string;
        };
        OpenShiftOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            branch_id: string;
            user: string;
            register: string;
            /** Format: date-time */
            opened_at: string;
        };
        OpeningIn: {
            client_request_id: string;
            /**
             * Format: uuid
             * @description Default: the session's branch
             */
            branch_id?: string;
            items: components["schemas"]["OpeningItemIn"][];
        };
        OpeningItemIn: {
            /** Format: uuid */
            variant_id: string;
            /** Format: decimal */
            quantity: string;
            /** Format: decimal */
            unit_cost: string;
            /**
             * Format: uuid
             * @description A pack unit; quantity and cost are per pack
             */
            unit_id?: string | null;
            batch_no?: string;
            /** Format: date */
            expiry_date?: string | null;
            /** Format: date */
            manufactured_date?: string | null;
        };
        OpeningOut: {
            /** Format: uuid */
            adjustment_id: string;
            adjustment_no: string;
            movements_created: number;
        };
        OwnerMembershipOut: {
            /** Format: uuid */
            membership_id: string;
            /** Format: uuid */
            shop_id: string;
            /** Format: uuid */
            user_id: string;
        };
        OwnerRequest: {
            phone: string;
            /** @default  */
            full_name: string;
            /** Format: email */
            email?: string | null;
            /**
             * @description Only for a new user; an existing user keeps their password.
             * @default
             */
            password: string;
        };
        POIn: {
            /** Format: uuid */
            supplier_id: string;
            /** Format: date */
            order_date: string;
            /** Format: date */
            expected_date?: string | null;
            items: components["schemas"]["POItemIn"][];
            note?: string;
        };
        POItemIn: {
            /** Format: uuid */
            variant_id: string;
            /** Format: uuid */
            unit_id: string;
            /** Format: decimal */
            qty_ordered: string;
            /** Format: decimal */
            unit_cost: string;
        };
        POItemOut: {
            /** Format: uuid */
            id: string;
            variant: components["schemas"]["PurchaseVariantRef"];
            unit: components["schemas"]["PurchaseUnitRef"];
            /** Format: decimal */
            qty_ordered: string;
            /** Format: decimal */
            qty_received: string;
            /** Format: decimal */
            unit_cost: string;
            /** Format: decimal */
            line_total: string;
        };
        POOut: {
            /** Format: uuid */
            id: string;
            po_no: string;
            status: string;
            branch: components["schemas"]["PurchaseRef"];
            supplier: components["schemas"]["PurchaseRef"];
            /** Format: date */
            order_date: string;
            /** Format: date */
            expected_date: string | null;
            /** Format: decimal */
            total: string;
            note: string;
            items: components["schemas"]["POItemOut"][];
            /** Format: date-time */
            created_at: string;
        };
        POOutCursorPage: {
            results: components["schemas"]["POOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        POPrintOut: {
            shop: components["schemas"]["POPrintShop"];
            branch: components["schemas"]["POPrintShop"];
            supplier: components["schemas"]["POPrintSupplier"];
            po_no: string;
            status: string;
            /** Format: date */
            order_date: string;
            /** Format: date */
            expected_date: string | null;
            lines: components["schemas"]["POItemOut"][];
            /** Format: decimal */
            total: string;
            note: string;
        };
        POPrintShop: {
            name: string;
            name_bn: string;
            bin_number: string;
            phone: string;
            address: string;
        };
        POPrintSupplier: {
            name: string;
            contact_person: string;
            phone: string;
            address: string;
            bin_number: string;
        };
        PRIn: {
            /** Format: uuid */
            supplier_id: string;
            /** Format: uuid */
            goods_receipt_id?: string | null;
            items: components["schemas"]["PRItemIn"][];
            reason?: string;
            /**
             * Format: uuid
             * @description purchase_return, when your role needs it
             */
            approval_id?: string | null;
        };
        PRItemIn: {
            /** Format: uuid */
            variant_id: string;
            /** Format: uuid */
            batch_id?: string | null;
            /**
             * Format: decimal
             * @description In base units
             */
            quantity: string;
            /**
             * Format: decimal
             * @description Per base unit
             */
            unit_cost: string;
        };
        PRItemOut: {
            /** Format: uuid */
            id: string;
            variant: components["schemas"]["PurchaseVariantRef"];
            /** Format: uuid */
            batch_id: string | null;
            /** Format: decimal */
            quantity: string;
            /** Format: decimal */
            unit_cost: string;
        };
        PROut: {
            /** Format: uuid */
            id: string;
            return_no: string;
            branch: components["schemas"]["PurchaseRef"];
            supplier: components["schemas"]["PurchaseRef"];
            /** Format: uuid */
            goods_receipt_id: string | null;
            /** Format: decimal */
            total: string;
            reason: string;
            created_by: components["schemas"]["PurchaseRef"];
            /** Format: date-time */
            created_at: string;
            items: components["schemas"]["PRItemOut"][];
        };
        PROutCursorPage: {
            results: components["schemas"]["PROut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        PaginatedAuditLogOutList: {
            results: components["schemas"]["AuditLogOut"][];
            /** @description Cursor for more */
            next: string | null;
        };
        /**
         * @description * `58` - 58
         *     * `80` - 80
         * @enum {string}
         */
        PaperWidthEnum: "58" | "80";
        Party: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        PatchedAttributeIn: {
            key?: string;
            label?: string;
            label_bn?: string;
            data_type?: components["schemas"]["DataTypeEnum"];
            is_required?: boolean;
            options?: string[] | null;
            is_searchable?: boolean;
            sort_order?: number;
        };
        PatchedBranchIn: {
            code?: string;
            name?: string;
            address?: string;
            phone?: string;
            bin_number?: string;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        PatchedBrandIn: {
            name?: string;
        };
        PatchedCategoryIn: {
            /** Format: uuid */
            parent_id?: string | null;
            name?: string;
            name_bn?: string;
            sort_order?: number;
        };
        PatchedConversionUpdate: {
            /** Format: decimal */
            factor_to_base?: string;
            /** Format: decimal */
            sale_price?: string | null;
        };
        PatchedCouponPatch: {
            /** Format: uuid */
            promotion_id?: string;
            /** @description Stored upper-case */
            code?: string;
            usage_limit?: number | null;
            per_customer_limit?: number | null;
            /** Format: date-time */
            valid_from?: string | null;
            /** Format: date-time */
            expires_at?: string | null;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        PatchedCustomerGroupIn: {
            name?: string;
            /** Format: decimal */
            discount_percent?: string;
        };
        PatchedCustomerPatch: {
            /** Format: uuid */
            customer_group_id?: string | null;
            name?: string;
            phone?: string;
            email?: string;
            address?: string;
            /** Format: date */
            birthday?: string | null;
            /** Format: decimal */
            credit_limit?: string;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        PatchedExpenseCategoryPatch: {
            name?: string;
            name_bn?: string;
        };
        PatchedExpensePatch: {
            /** Format: uuid */
            branch_id?: string;
            /** Format: uuid */
            expense_category_id?: string;
            /** Format: decimal */
            amount?: string;
            /** Format: date */
            expense_date?: string;
            /** Format: uuid */
            payment_method_id?: string;
            from_drawer?: boolean;
            note?: string;
        };
        PatchedGiftCardPatch: {
            status?: components["schemas"]["GiftCardPatchStatusEnum"];
            /** Format: date */
            expires_at?: string | null;
        };
        PatchedMemberUpdate: {
            /** Format: uuid */
            role_id?: string;
            all_branches?: boolean;
            branch_ids?: string[];
            status?: components["schemas"]["ActiveSuspendedStatusEnum"];
        };
        PatchedModulesRequest: {
            enabled_modules?: components["schemas"]["Modules"];
        };
        PatchedPOPatch: {
            /** Format: uuid */
            supplier_id?: string;
            /** Format: date */
            order_date?: string;
            /** Format: date */
            expected_date?: string | null;
            items?: components["schemas"]["POItemIn"][];
            note?: string;
        };
        PatchedPaymentFailIn: {
            verification_status?: components["schemas"]["VerificationStatusEnum"];
            reason?: string;
            /** Format: uuid */
            approval_id?: string;
        };
        PatchedPaymentMethodPatch: {
            code?: components["schemas"]["CodeEnum"];
            name?: string;
            name_bn?: string;
            requires_reference?: boolean;
            is_active?: boolean;
        };
        PatchedProductUpdate: {
            /** Format: uuid */
            category_id?: string | null;
            /** Format: uuid */
            brand_id?: string | null;
            /** Format: uuid */
            tax_rate_id?: string | null;
            name_bn?: string;
            description?: string;
            is_weighted?: boolean;
            track_stock?: boolean;
            track_batches?: boolean;
            has_expiry?: boolean;
            allow_negative_stock?: boolean;
            attributes?: {
                [key: string]: unknown;
            };
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
            /** Format: uuid */
            base_unit_id?: string;
            name?: string;
            product_type?: components["schemas"]["ProductTypeEnum"];
        };
        PatchedPromotionPatch: {
            name?: string;
            promo_type?: components["schemas"]["PromoTypeEnum"];
            scope?: components["schemas"]["PromotionScopeEnum"];
            /** @description percent: {percent}; fixed: {amount}; bogo: {buy_qty, free_qty}; min_purchase: {min_amount, percent or amount}. Amounts as decimal strings. */
            config?: unknown;
            /** Format: date-time */
            starts_at?: string;
            /** Format: date-time */
            ends_at?: string | null;
            /** @description {weekdays: [1 (Monday) .. 7], from_time: HH:MM, to_time: HH:MM}, in the shop's time zone */
            schedule?: unknown;
            priority?: number;
            is_stackable?: boolean;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
            targets?: components["schemas"]["TargetIn"][];
        };
        PatchedReasonIn: {
            name?: string;
            name_bn?: string;
        };
        PatchedRegisterIn: {
            /** Format: uuid */
            branch_id?: string;
            code?: string;
            name?: string;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        PatchedRoleIn: {
            name?: string;
            /** Format: decimal */
            max_discount_percent?: string;
            permissions?: components["schemas"]["Grant"][];
        };
        PatchedShopSettings: {
            return_days?: number;
            stock_policy?: components["schemas"]["StockPolicyEnum"];
            idle_lock_minutes?: number;
            /** Format: decimal */
            service_charge_percent?: string;
            loyalty_rule?: components["schemas"]["LoyaltyRule"];
            digits?: components["schemas"]["LanguageEnum"];
            expiry_warning_days?: number;
            scale_barcode?: components["schemas"]["ScaleBarcode"] | null;
            vat_regime?: components["schemas"]["VatRegimeEnum"];
            /** Format: decimal */
            turnover_tax_percent?: string;
            /** @description How long a manager's approval stays usable (D-083) */
            approval_minutes?: number;
            /** @description Days before an unpaid customer due raises an alert */
            due_alert_days?: number;
            /**
             * Format: decimal
             * @description A shift closing further off than this many taka raises an alert
             */
            cash_difference_alert?: string;
        };
        PatchedShopTypeUpdate: {
            name?: string;
            default_modules?: components["schemas"]["Modules"];
            default_attributes?: {
                [key: string]: unknown;
            }[];
            default_settings?: {
                [key: string]: unknown;
            };
        };
        PatchedShopUpdate: {
            name?: string;
            name_bn?: string;
            bin_number?: string;
            phone?: string;
            email?: string;
        };
        PatchedShopUpdateRequest: {
            name_bn?: string;
            bin_number?: string;
            phone?: string;
            email?: string;
            timezone?: string;
            default_language?: components["schemas"]["LanguageEnum"];
            name?: string;
        };
        PatchedSupplierPatch: {
            name?: string;
            contact_person?: string;
            phone?: string;
            email?: string;
            address?: string;
            bin_number?: string;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        PatchedTaxRateIn: {
            name?: string;
            tax_type?: components["schemas"]["TaxTypeEnum"];
            /** Format: decimal */
            rate_percent?: string;
            /** Format: decimal */
            sd_percent?: string;
            is_inclusive?: boolean;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        PatchedUnitIn: {
            code?: string;
            name?: string;
            name_bn?: string;
            allows_decimal?: boolean;
        };
        PatchedVariantUpdate: {
            sku?: string;
            name?: string;
            option_values?: {
                [key: string]: string;
            };
            /** Format: decimal */
            cost_price?: string;
            /** Format: decimal */
            sale_price?: string;
            scale_plu?: string | null;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        PaymentIn: {
            /** Format: uuid */
            payment_method_id: string;
            /** Format: decimal */
            amount: string;
            /**
             * Format: decimal
             * @description Cash handed over (cash only)
             */
            tendered?: string | null;
            transaction_ref?: string;
            /**
             * @description Card or MFS: the cashier checked the slip
             * @default false
             */
            confirmed: boolean;
            /** @description With the gift_card method */
            gift_card_code?: string;
            /** @description With the loyalty method: the points used; amount must be what they are worth */
            points?: number | null;
        };
        PaymentMethodIn: {
            code: components["schemas"]["CodeEnum"];
            name: string;
            name_bn?: string;
            requires_reference?: boolean;
            is_active?: boolean;
        };
        PaymentMethodOut: {
            /** Format: uuid */
            id: string;
            code: string;
            name: string;
            name_bn: string;
            requires_reference: boolean;
            is_active: boolean;
        };
        PaymentMethodOutPage: {
            results: components["schemas"]["PaymentMethodOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        PaymentOut: {
            /** Format: uuid */
            id: string;
            /** @description The method's code */
            method: string;
            direction: string;
            /** Format: decimal */
            amount: string;
            /** Format: decimal */
            tendered: string | null;
            transaction_ref: string;
            verification_status: string;
            /** Format: date-time */
            paid_at: string;
        };
        PermissionOut: {
            code: string;
            description: string;
            area: string;
        };
        PermissionOutPage: {
            results: components["schemas"]["PermissionOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        PhoneRequest: {
            phone: string;
        };
        PinLoginRequest: {
            /** Format: uuid */
            user_id: string;
            pin: string;
        };
        PinRequest: {
            pin: string;
        };
        PreviewIn: {
            lines: components["schemas"]["SaleLineIn"][];
            /** Format: uuid */
            customer_id?: string | null;
            coupon_code?: string;
            bill_discount?: components["schemas"]["DiscountIn"] | null;
        };
        PreviewLineOut: {
            /** Format: uuid */
            variant_id: string;
            name: string;
            name_bn: string;
            sku: string;
            unit: components["schemas"]["UnitRef"];
            /** Format: decimal */
            quantity: string;
            /** Format: decimal */
            unit_price: string;
            /** Format: decimal */
            discount_amount: string;
            tax_type: string;
            /** Format: decimal */
            sd_percent: string;
            /** Format: decimal */
            sd_amount: string;
            /** Format: decimal */
            tax_rate_percent: string;
            /** Format: decimal */
            tax_amount: string;
            /** Format: decimal */
            line_total: string;
            /** @description Item and category offers on this line (D-104) */
            promotions: components["schemas"]["OfferOut"][];
        };
        PreviewOut: {
            /** Format: decimal */
            subtotal: string;
            /** Format: decimal */
            discount_total: string;
            /** Format: decimal */
            sd_total: string;
            /** Format: decimal */
            tax_total: string;
            /** Format: decimal */
            service_charge: string;
            /** Format: decimal */
            grand_total: string;
            lines: components["schemas"]["PreviewLineOut"][];
            coupon_code: string | null;
            /** @description Every offer on the bill, with its total */
            promotions: components["schemas"]["OfferOut"][];
            warnings: components["schemas"]["Warning"][];
        };
        /**
         * @description * `group` - group
         *     * `branch` - branch
         *     * `default` - default
         * @enum {string}
         */
        PriceSourceEnum: "group" | "branch" | "default";
        PrintedOut: {
            print_count: number;
            is_duplicate: boolean;
        };
        ProductCreate: {
            /** Format: uuid */
            category_id?: string | null;
            /** Format: uuid */
            brand_id?: string | null;
            /** Format: uuid */
            tax_rate_id?: string | null;
            name_bn?: string;
            description?: string;
            is_weighted?: boolean;
            track_stock?: boolean;
            track_batches?: boolean;
            has_expiry?: boolean;
            allow_negative_stock?: boolean;
            attributes?: {
                [key: string]: unknown;
            };
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
            /** Format: uuid */
            base_unit_id: string;
            name: string;
            product_type: components["schemas"]["ProductTypeEnum"];
            variants: components["schemas"]["VariantIn"][];
        };
        ProductOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            category_id: string | null;
            /** Format: uuid */
            brand_id: string | null;
            base_unit: components["schemas"]["_UnitRef"];
            /** Format: uuid */
            tax_rate_id: string | null;
            name: string;
            name_bn: string;
            description: string;
            product_type: string;
            is_weighted: boolean;
            track_stock: boolean;
            track_batches: boolean;
            has_expiry: boolean;
            allow_negative_stock: boolean;
            attributes: {
                [key: string]: unknown;
            };
            image_url: string | null;
            status: string;
            /** Format: date-time */
            created_at: string;
            variants: components["schemas"]["VariantOut"][];
        };
        ProductOutCursorPage: {
            results: components["schemas"]["ProductOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        /**
         * @description * `simple` - Simple
         *     * `variable` - With variants
         *     * `combo` - Combo
         *     * `service` - Service
         * @enum {string}
         */
        ProductTypeEnum: "simple" | "variable" | "combo" | "service";
        ProfitLossOut: {
            /** Format: date */
            date_from: string;
            /** Format: date */
            date_to: string;
            /**
             * Format: decimal
             * @description Sold, without VAT and SD
             */
            sales: string;
            /**
             * Format: decimal
             * @description Refunded, without VAT and SD
             */
            returns: string;
            /** Format: decimal */
            net_sales: string;
            /**
             * Format: decimal
             * @description Cost of what sold less cost of what came back
             */
            cost_of_goods: string;
            /** Format: decimal */
            gross_profit: string;
            expenses_by_category: components["schemas"]["ExpenseLine"][];
            /** Format: decimal */
            expenses_total: string;
            /** Format: decimal */
            net_profit: string;
        };
        /**
         * @description * `percent` - percent
         *     * `fixed` - fixed
         *     * `bogo` - bogo
         *     * `min_purchase` - min_purchase
         * @enum {string}
         */
        PromoTypeEnum: "percent" | "fixed" | "bogo" | "min_purchase";
        PromotionIn: {
            name: string;
            promo_type: components["schemas"]["PromoTypeEnum"];
            scope: components["schemas"]["PromotionScopeEnum"];
            /** @description percent: {percent}; fixed: {amount}; bogo: {buy_qty, free_qty}; min_purchase: {min_amount, percent or amount}. Amounts as decimal strings. */
            config: unknown;
            /** Format: date-time */
            starts_at: string;
            /** Format: date-time */
            ends_at?: string | null;
            /** @description {weekdays: [1 (Monday) .. 7], from_time: HH:MM, to_time: HH:MM}, in the shop's time zone */
            schedule?: unknown;
            priority: number;
            is_stackable?: boolean;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
            targets?: components["schemas"]["TargetIn"][];
        };
        PromotionOut: {
            /** Format: uuid */
            id: string;
            name: string;
            promo_type: string;
            scope: string;
            config: unknown;
            /** Format: date-time */
            starts_at: string;
            /** Format: date-time */
            ends_at: string | null;
            schedule: unknown;
            priority: number;
            is_stackable: boolean;
            status: string;
            /** @description False once the promotion has a coupon: then it applies only with one */
            is_automatic: boolean;
            targets: components["schemas"]["TargetOut"][];
            /** Format: date-time */
            created_at: string;
            /** Format: date-time */
            updated_at: string;
        };
        PromotionOutCursorPage: {
            results: components["schemas"]["PromotionOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        /**
         * @description * `item` - item
         *     * `category` - category
         *     * `bill` - bill
         * @enum {string}
         */
        PromotionScopeEnum: "item" | "category" | "bill";
        PurchaseRef: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        PurchaseRegisterRow: {
            /** Format: uuid */
            id: string;
            receipt_no: string;
            supplier_invoice_no: string;
            /** Format: date-time */
            at: string;
            supplier_name: string;
            supplier_bin: string;
            /**
             * Format: decimal
             * @description Subtotal less discount
             */
            value: string;
            /** Format: decimal */
            sd: string;
            /** Format: decimal */
            vat: string;
            /** Format: decimal */
            total: string;
        };
        PurchaseUnitRef: {
            /** Format: uuid */
            id: string;
            code: string;
        };
        PurchaseVariantRef: {
            /** Format: uuid */
            id: string;
            sku: string;
            name: string;
        };
        ReadOut: {
            is_read: boolean;
            /** Format: date-time */
            read_at: string | null;
        };
        ReasonIn: {
            name: string;
            name_bn?: string;
        };
        ReasonOut: {
            /** Format: uuid */
            id: string;
            name: string;
            name_bn: string;
        };
        ReasonOutPage: {
            results: components["schemas"]["ReasonOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        ReasonRequest: {
            reason: string;
        };
        ReceiptCustomer: {
            name: string;
            phone: string;
        };
        ReceiptLine: {
            name: string;
            name_bn: string;
            /** Format: decimal */
            quantity: string;
            unit: string;
            /** Format: decimal */
            unit_price: string;
            /** Format: decimal */
            discount: string;
            /** Format: decimal */
            sd_amount: string;
            /** Format: decimal */
            tax_rate_percent: string;
            /** Format: decimal */
            tax_amount: string;
            /** Format: decimal */
            line_total: string;
        };
        ReceiptOut: {
            shop: components["schemas"]["ReceiptShop"];
            branch: components["schemas"]["ReceiptParty"];
            buyer: components["schemas"]["BuyerOut"] | null;
            template: components["schemas"]["ReceiptTemplateOut"];
            bill_no: string;
            /** @description A voided sale prints marked as void */
            status: string;
            /**
             * Format: date-time
             * @description In the shop's time zone
             */
            sold_at: string;
            cashier_name: string;
            register_name: string;
            customer: components["schemas"]["ReceiptCustomer"] | null;
            lines: components["schemas"]["ReceiptLine"][];
            totals: components["schemas"]["ReceiptTotals"];
            /** Format: decimal */
            sd_total: string;
            tax_breakdown: components["schemas"]["ReceiptTax"][];
            payments: components["schemas"]["ReceiptPayment"][];
            /** Format: decimal */
            change_given: string;
            /** @description Null when the QR is off */
            qr_payload: string | null;
            /** @description True once the receipt was printed before */
            is_duplicate: boolean;
            print_count: number;
        };
        ReceiptParty: {
            name: string;
            name_bn: string;
            bin_number: string;
            phone: string;
            email: string;
            address: string;
        };
        ReceiptPayment: {
            method: string;
            /** Format: decimal */
            amount: string;
            /** Format: decimal */
            tendered: string | null;
            transaction_ref: string;
        };
        ReceiptShop: {
            name: string;
            name_bn: string;
            bin_number: string;
            phone: string;
            email: string;
            address: string;
            vat_regime: string;
        };
        ReceiptTax: {
            /** Format: decimal */
            rate: string;
            /** Format: decimal */
            taxable: string;
            /** Format: decimal */
            tax: string;
        };
        ReceiptTemplateOut: {
            paper_width: string;
            header_text: string;
            footer_text: string;
            show_qr: boolean;
            logo_url: string | null;
            layout: unknown;
        };
        ReceiptTotals: {
            /** Format: decimal */
            subtotal: string;
            /** Format: decimal */
            discount_total: string;
            /** Format: decimal */
            sd_total: string;
            /** Format: decimal */
            tax_total: string;
            /** Format: decimal */
            service_charge: string;
            /** Format: decimal */
            grand_total: string;
            /** Format: decimal */
            paid_total: string;
            /** Format: decimal */
            due_amount: string;
        };
        RedemptionOut: {
            /** Format: uuid */
            sale_id: string;
            customer: components["schemas"]["NamedRef"] | null;
            /** Format: date-time */
            redeemed_at: string;
        };
        RedemptionOutCursorPage: {
            results: components["schemas"]["RedemptionOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        Ref: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        /**
         * @description * `cash_back` - cash_back
         *     * `store_credit` - store_credit
         *     * `exchange` - exchange
         * @enum {string}
         */
        RefundTypeEnum: "cash_back" | "store_credit" | "exchange";
        RegisterCreated: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            branch_id: string;
            code: string;
            name: string;
            status: string;
            /** @description Shown once; only its hash is stored (D-033) */
            device_code: string;
        };
        RegisterIn: {
            /** Format: uuid */
            branch_id: string;
            code: string;
            name: string;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        RegisterOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            branch_id: string;
            code: string;
            name: string;
            status: string;
        };
        RegisterOutPage: {
            results: components["schemas"]["RegisterOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        ResetPasswordRequest: {
            phone: string;
            reason: string;
        };
        ReturnCreateIn: {
            client_request_id: string;
            /** Format: uuid */
            sale_id: string;
            lines: components["schemas"]["ReturnLineIn"][];
            refund_type: components["schemas"]["RefundTypeEnum"];
            /**
             * Format: uuid
             * @description A cash method; refunds are paid in cash at launch (D-051). Default: cash.
             */
            refund_payment_method_id?: string | null;
            exchange_sale?: components["schemas"]["ExchangeSaleIn"] | null;
            reason?: string;
            /**
             * Format: uuid
             * @description A `return` approval for this sale when your role needs one, or a `return_window` approval for this sale once the return window has passed
             */
            approval_id?: string | null;
        };
        ReturnLineIn: {
            /** Format: uuid */
            sale_item_id: string;
            /** Format: decimal */
            quantity: string;
            item_condition: components["schemas"]["ItemConditionEnum"];
        };
        ReturnLineOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            sale_item_id: string;
            /** Format: uuid */
            variant_id: string;
            name: string;
            /** Format: decimal */
            quantity: string;
            item_condition: string;
            /** Format: decimal */
            refund_amount: string;
            /** Format: decimal */
            sd_amount: string;
            /** Format: decimal */
            tax_amount: string;
        };
        /** @description A return (`returns.create`, `returns.get`). */
        ReturnOut: {
            /** Format: uuid */
            id: string;
            return_no: string;
            credit_note_no: string | null;
            /** Format: uuid */
            sale_id: string;
            bill_no: string;
            /** Format: decimal */
            refund_total: string;
            refund_type: string;
            processed_by: components["schemas"]["Ref"];
            /** Format: date-time */
            created_at: string;
            branch: components["schemas"]["Ref"];
            /** Format: uuid */
            shift_id: string;
            approved_by: components["schemas"]["Ref"] | null;
            /** Format: uuid */
            exchange_sale_id: string | null;
            reason: string;
            lines: components["schemas"]["ReturnLineOut"][];
            /** @description The refund paid out (direction out) and, for an exchange, the part of it that paid the new bill (direction in, on that bill) */
            payments: components["schemas"]["ReturnPaymentOut"][];
        };
        ReturnPaymentOut: {
            /** Format: uuid */
            id: string;
            /** @description The method's code */
            method: string;
            direction: string;
            /** Format: decimal */
            amount: string;
            /** Format: decimal */
            tendered: string | null;
            transaction_ref: string;
            verification_status: string;
            /** Format: date-time */
            paid_at: string;
            /** Format: uuid */
            sale_return_id: string;
        };
        /** @description A row of `returns.list` (API.md 4.12). */
        ReturnSummaryOut: {
            /** Format: uuid */
            id: string;
            return_no: string;
            credit_note_no: string | null;
            /** Format: uuid */
            sale_id: string;
            bill_no: string;
            /** Format: decimal */
            refund_total: string;
            refund_type: string;
            processed_by: components["schemas"]["Ref"];
            /** Format: date-time */
            created_at: string;
        };
        ReturnSummaryOutCursorPage: {
            results: components["schemas"]["ReturnSummaryOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        ReturnableLineOut: {
            /** Format: uuid */
            sale_item_id: string;
            name: string;
            /** Format: decimal */
            sold_qty: string;
            /** Format: decimal */
            returned_qty: string;
            /** Format: decimal */
            returnable_qty: string;
            /** Format: decimal */
            unit_price: string;
        };
        ReturnableOut: {
            within_window: boolean;
            /** Format: date-time */
            window_ends_at: string;
            lines: components["schemas"]["ReturnableLineOut"][];
        };
        RoleIn: {
            name: string;
            /** Format: decimal */
            max_discount_percent?: string;
            permissions: components["schemas"]["Grant"][];
        };
        RoleOut: {
            /** Format: uuid */
            id: string;
            name: string;
            is_owner: boolean;
            is_system: boolean;
            /** Format: decimal */
            max_discount_percent: string;
            permissions: components["schemas"]["Grant"][];
        };
        RoleOutPage: {
            results: components["schemas"]["RoleOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        SaleBatchRef: {
            /** Format: uuid */
            id: string;
            batch_no: string;
            /** Format: date */
            expiry_date: string | null;
        };
        SaleCompleteIn: {
            payments: components["schemas"]["PaymentIn"][];
            /**
             * Format: uuid
             * @description When credit is over the customer's limit (credit_limit)
             */
            approval_id?: string | null;
        };
        SaleCreateIn: {
            lines: components["schemas"]["SaleLineIn"][];
            /** Format: uuid */
            customer_id?: string | null;
            coupon_code?: string;
            bill_discount?: components["schemas"]["DiscountIn"] | null;
            client_request_id: string;
            status: components["schemas"]["SaleCreateInStatusEnum"];
            buyer?: components["schemas"]["BuyerIn"] | null;
            payments?: components["schemas"]["PaymentIn"][];
            note?: string;
            /**
             * Format: uuid
             * @description When a discount is over the role's limit, or else when credit is over the customer's limit (credit_limit)
             */
            approval_id?: string | null;
        };
        /**
         * @description * `completed` - completed
         *     * `held` - held
         * @enum {string}
         */
        SaleCreateInStatusEnum: "completed" | "held";
        SaleLineIn: {
            /** Format: uuid */
            variant_id: string;
            /** Format: uuid */
            unit_id: string;
            /** Format: decimal */
            quantity: string;
            /** Format: uuid */
            batch_id?: string | null;
            discount?: components["schemas"]["DiscountIn"] | null;
            /**
             * Format: decimal
             * @description Only with sale.price_override
             */
            unit_price?: string | null;
        };
        SaleLineOut: {
            /** Format: uuid */
            variant_id: string;
            name: string;
            name_bn: string;
            sku: string;
            unit: components["schemas"]["UnitRef"];
            /** Format: decimal */
            quantity: string;
            /** Format: decimal */
            unit_price: string;
            /** Format: decimal */
            discount_amount: string;
            tax_type: string;
            /** Format: decimal */
            sd_percent: string;
            /** Format: decimal */
            sd_amount: string;
            /** Format: decimal */
            tax_rate_percent: string;
            /** Format: decimal */
            tax_amount: string;
            /** Format: decimal */
            line_total: string;
            /** @description Item and category offers on this line (D-104) */
            promotions: components["schemas"]["OfferOut"][];
            /** Format: uuid */
            id: string;
            batch: components["schemas"]["SaleBatchRef"] | null;
        };
        SaleOut: {
            /** Format: decimal */
            subtotal: string;
            /** Format: decimal */
            discount_total: string;
            /** Format: decimal */
            sd_total: string;
            /** Format: decimal */
            tax_total: string;
            /** Format: decimal */
            service_charge: string;
            /** Format: decimal */
            grand_total: string;
            /** Format: uuid */
            id: string;
            bill_no: string | null;
            status: string;
            branch: components["schemas"]["Ref"];
            register: components["schemas"]["Ref"];
            /** Format: uuid */
            shift_id: string;
            cashier: components["schemas"]["Ref"];
            customer: components["schemas"]["Ref"] | null;
            lines: components["schemas"]["SaleLineOut"][];
            /** Format: decimal */
            paid_total: string;
            /** Format: decimal */
            change_given: string;
            /** Format: decimal */
            due_amount: string;
            payments: components["schemas"]["PaymentOut"][];
            coupon_code: string | null;
            /** @description Every offer on the bill, with its total */
            promotions: components["schemas"]["OfferOut"][];
            buyer: components["schemas"]["BuyerOut"] | null;
            print_count: number;
            note: string;
            /** Format: date-time */
            sold_at: string | null;
            voided_by: components["schemas"]["Ref"] | null;
            /** Format: date-time */
            voided_at: string | null;
            void_reason: string;
        };
        /** @description A row of a sales list (the `sales.list` item, API.md 4.8). */
        SaleSummaryOut: {
            /** Format: uuid */
            id: string;
            bill_no: string | null;
            status: string;
            /** Format: decimal */
            grand_total: string;
            /** Format: decimal */
            paid_total: string;
            /** Format: decimal */
            due_amount: string;
            customer: components["schemas"]["Ref"] | null;
            cashier: components["schemas"]["Ref"];
            /** Format: date-time */
            sold_at: string | null;
        };
        SaleSummaryOutCursorPage: {
            results: components["schemas"]["SaleSummaryOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        SaleUpdateIn: {
            lines: components["schemas"]["SaleLineIn"][];
            /** Format: uuid */
            customer_id?: string | null;
            coupon_code?: string;
            bill_discount?: components["schemas"]["DiscountIn"] | null;
            note?: string;
            /** Format: uuid */
            approval_id?: string | null;
        };
        SalesChecks: {
            /** @description The bills and the stock ledger agree for the range (M7, D-101) */
            stock_matches_sales: boolean;
            mismatches: components["schemas"]["MismatchOut"][];
        };
        SalesRegisterRow: {
            kind: components["schemas"]["KindEnum"];
            /** Format: uuid */
            id: string;
            /** @description Bill number or return number */
            document_no: string;
            credit_note_no: string | null;
            bill_no: string;
            /** Format: date-time */
            at: string;
            buyer_name: string;
            buyer_bin: string;
            /** Format: decimal */
            taxable: string;
            /** Format: decimal */
            sd: string;
            /** Format: decimal */
            vat: string;
            /** Format: decimal */
            total: string;
        };
        SalesReportOut: {
            scope: components["schemas"]["ScopeEnum"];
            rows: components["schemas"]["SalesRow"][];
            totals: components["schemas"]["SalesTotals"];
            /** @description Null for own-scope reports */
            checks: components["schemas"]["SalesChecks"] | null;
        };
        SalesRow: {
            /**
             * Format: date
             * @description The day, the Monday of the week, or the 1st
             */
            period: string;
            bills: number;
            /** Format: decimal */
            sales_total: string;
            /** Format: decimal */
            discount_total: string;
            /** Format: decimal */
            tax_total: string;
            /** Format: decimal */
            returns_total: string;
            /** Format: decimal */
            net_total: string;
        };
        SalesTotals: {
            bills: number;
            /** Format: decimal */
            sales_total: string;
            /** Format: decimal */
            discount_total: string;
            /** Format: decimal */
            tax_total: string;
            /** Format: decimal */
            returns_total: string;
            /** Format: decimal */
            net_total: string;
        };
        /** @description D-046: one weighing-scale EAN-13 format per shop. */
        ScaleBarcode: {
            /** @description Two digits, not 20 */
            prefix: string;
            item_digits: number;
            value_type: components["schemas"]["ValueTypeEnum"];
            value_digits: number;
        };
        /**
         * @description * `all` - all
         *     * `own` - own
         * @enum {string}
         */
        ScopeEnum: "all" | "own";
        SetPinRequest: {
            current_password: string;
            /** @description 4 to 6 digits */
            pin: string;
        };
        ShiftCloseOut: {
            shift: components["schemas"]["ShiftOut"];
            z_report: components["schemas"]["ZReportOut"];
        };
        ShiftCloseRequest: {
            /** Format: decimal */
            counted_cash: string;
            /** @default  */
            note: string;
        };
        ShiftOpenRequest: {
            client_request_id: string;
            /** Format: decimal */
            opening_cash: string;
        };
        ShiftOut: {
            /** Format: uuid */
            id: string;
            branch: components["schemas"]["_Ref"];
            register: components["schemas"]["_Ref"];
            user: components["schemas"]["_UserRef"];
            status: string;
            /** Format: decimal */
            opening_cash: string;
            /**
             * Format: decimal
             * @description Only for shift.view_all, or after close (the cashier counts blind)
             */
            expected_cash: string | null;
            /** Format: decimal */
            counted_cash: string | null;
            /** Format: decimal */
            cash_difference: string | null;
            close_note: string;
            /** Format: date-time */
            opened_at: string;
            /** Format: date-time */
            closed_at: string | null;
        };
        ShiftOutCursorPage: {
            results: components["schemas"]["ShiftOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        /** @description The D-038 keys plus failed_payments (D-042); amounts are decimal strings. */
        ShiftSummaryOut: {
            opening_cash: string;
            sales_count: number;
            sales_total: string;
            by_payment_method: components["schemas"]["_MethodAmount"][];
            returns_total: string;
            voids_count: number;
            voids_total: string;
            cash_in: string;
            cash_out: string;
            drawer_expenses: string;
            drawer_supplier_payments: string;
            due_collections: string;
            failed_payments: string;
            tax_total: string;
        };
        ShopCreateRequest: {
            name_bn?: string;
            bin_number?: string;
            phone?: string;
            email?: string;
            timezone?: string;
            default_language?: components["schemas"]["LanguageEnum"];
            name: string;
            /** Format: uuid */
            shop_type_id: string;
            /** @default BDT */
            currency_code: string;
            first_owner: components["schemas"]["OwnerRequest"];
        };
        ShopCreated: {
            /** Format: uuid */
            id: string;
            name: string;
            name_bn: string;
            type: components["schemas"]["_ShopTypeRef"];
            bin_number: string;
            phone: string;
            email: string;
            currency_code: string;
            timezone: string;
            default_language: string;
            enabled_modules: {
                [key: string]: unknown;
            };
            status: string;
            is_demo: boolean;
            /** Format: date-time */
            created_at: string;
            owners: components["schemas"]["_OwnerOut"][];
            owners_count: number;
            branches_count: number;
            /** Format: uuid */
            owner_membership_id: string;
        };
        ShopDetail: {
            /** Format: uuid */
            id: string;
            name: string;
            name_bn: string;
            type: components["schemas"]["_ShopTypeRef"];
            bin_number: string;
            phone: string;
            email: string;
            currency_code: string;
            timezone: string;
            default_language: string;
            enabled_modules: {
                [key: string]: unknown;
            };
            status: string;
            is_demo: boolean;
            /** Format: date-time */
            created_at: string;
            owners: components["schemas"]["_OwnerOut"][];
            owners_count: number;
            branches_count: number;
        };
        ShopListItem: {
            /** Format: uuid */
            id: string;
            name: string;
            type: string;
            status: string;
            owners_count: number;
            branches_count: number;
            /** Format: date-time */
            created_at: string;
        };
        ShopListItemCursorPage: {
            results: components["schemas"]["ShopListItem"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        ShopOut: {
            /** Format: uuid */
            id: string;
            name: string;
            name_bn: string;
            bin_number: string;
            phone: string;
            email: string;
            currency_code: string;
            timezone: string;
            default_language: string;
            enabled_modules: {
                [key: string]: boolean;
            };
            status: string;
            /** @description The version this shop accepted, or empty */
            terms_version: string;
            /** @description The version owners must accept */
            current_terms_version: string;
        };
        ShopSettings: {
            return_days: number;
            stock_policy: components["schemas"]["StockPolicyEnum"];
            idle_lock_minutes: number;
            /** Format: decimal */
            service_charge_percent: string;
            loyalty_rule: components["schemas"]["LoyaltyRule"];
            digits: components["schemas"]["LanguageEnum"];
            expiry_warning_days: number;
            scale_barcode: components["schemas"]["ScaleBarcode"] | null;
            vat_regime: components["schemas"]["VatRegimeEnum"];
            /** Format: decimal */
            turnover_tax_percent: string;
            /** @description How long a manager's approval stays usable (D-083) */
            approval_minutes: number;
            /** @description Days before an unpaid customer due raises an alert */
            due_alert_days?: number;
            /**
             * Format: decimal
             * @description A shift closing further off than this many taka raises an alert
             */
            cash_difference_alert?: string;
        };
        ShopTypeOut: {
            /** Format: uuid */
            id: string;
            code: string;
            name: string;
            default_modules: {
                [key: string]: boolean;
            };
            default_attributes: {
                [key: string]: unknown;
            }[];
            default_settings: {
                [key: string]: unknown;
            };
        };
        SlipLine: {
            name: string;
            name_bn: string;
            /** Format: decimal */
            quantity: string;
            unit: string;
            /** Format: decimal */
            unit_price: string;
            item_condition: string;
            /** Format: decimal */
            sd_amount: string;
            /** Format: decimal */
            tax_rate_percent: string;
            /** Format: decimal */
            tax_amount: string;
            /** Format: decimal */
            refund_amount: string;
        };
        SlipOut: {
            shop: components["schemas"]["ReceiptShop"];
            branch: components["schemas"]["ReceiptParty"];
            buyer: components["schemas"]["BuyerOut"] | null;
            return_no: string;
            /** @description When the sale had a buyer BIN (D-060) */
            credit_note_no: string | null;
            /** @description The returned sale */
            bill_no: string;
            /**
             * Format: date-time
             * @description In the shop's time zone
             */
            sold_at: string;
            /**
             * Format: date-time
             * @description In the shop's time zone
             */
            returned_at: string;
            processed_by_name: string;
            register_name: string;
            lines: components["schemas"]["SlipLine"][];
            /** Format: decimal */
            sd_total: string;
            /** Format: decimal */
            tax_total: string;
            /** Format: decimal */
            refund_total: string;
            refund_type: string;
            /**
             * Format: decimal
             * @description Cash handed back (after what paid an exchange's new bill)
             */
            paid_out: string;
            exchange_bill_no: string | null;
            reason: string;
        };
        StockItem: {
            variant: components["schemas"]["DashboardVariant"];
            /** Format: decimal */
            quantity: string;
            /**
             * Format: decimal
             * @description product.cost.view
             */
            avg_cost: string | null;
            /**
             * Format: decimal
             * @description product.cost.view
             */
            stock_value: string | null;
            /**
             * @description Of the earliest batch with stock; null for items without expiry
             *
             *     * `expired` - expired
             *     * `expiring` - expiring
             *     * `ok` - ok
             */
            expiry_status: (components["schemas"]["ExpiryStatusEnum"] | components["schemas"]["NullEnum"]) | null;
            /** Format: date */
            earliest_expiry: string | null;
        };
        StockLookupOut: {
            /** Format: uuid */
            variant_id: string;
            /** Format: decimal */
            quantity_on_hand: string;
            /** @description First-expiring first */
            batches: components["schemas"]["LookupBatchOut"][];
        };
        /**
         * @description * `block` - block
         *     * `warn_allow` - warn_allow
         *     * `allow` - allow
         * @enum {string}
         */
        StockPolicyEnum: "block" | "warn_allow" | "allow";
        StockReportOut: {
            /** Format: date */
            as_of: string | null;
            items: components["schemas"]["StockItem"][];
            /** Format: decimal */
            total_value: string | null;
        };
        SupplierIn: {
            name: string;
            contact_person?: string;
            phone?: string;
            email?: string;
            address?: string;
            bin_number?: string;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        SupplierLedgerOut: {
            /** Format: uuid */
            id: string;
            entry_type: string;
            /** Format: decimal */
            amount: string;
            /** Format: decimal */
            balance_after: string;
            /** Format: uuid */
            goods_receipt_id: string | null;
            /** Format: uuid */
            purchase_return_id: string | null;
            /** Format: uuid */
            supplier_payment_id: string | null;
            /** Format: date-time */
            created_at: string;
        };
        SupplierLedgerOutCursorPage: {
            results: components["schemas"]["SupplierLedgerOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        SupplierOut: {
            /** Format: uuid */
            id: string;
            name: string;
            contact_person: string;
            phone: string;
            email: string;
            address: string;
            bin_number: string;
            /** Format: decimal */
            payable_balance: string;
            status: string;
            /** Format: date-time */
            created_at: string;
        };
        SupplierOutCursorPage: {
            results: components["schemas"]["SupplierOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        SupplierPaymentCreatedOut: {
            /** Format: uuid */
            id: string;
            /** Format: decimal */
            amount: string;
            /** Format: decimal */
            payable_balance_after: string;
        };
        SupplierPaymentIn: {
            client_request_id: string;
            /** Format: decimal */
            amount: string;
            /** Format: uuid */
            payment_method_id: string;
            /**
             * Format: uuid
             * @description Default: yours
             */
            branch_id?: string | null;
            reference?: string;
            /**
             * @description Cash from your open shift's drawer; counts in its expected cash (D-038)
             * @default false
             */
            from_drawer: boolean;
            /**
             * Format: uuid
             * @description supplier_overpay to pay more than owed; supplier_payment if your role needs it
             */
            approval_id?: string | null;
        };
        SupplierPaymentOut: {
            /** Format: uuid */
            id: string;
            /** Format: decimal */
            amount: string;
            /** @description The payment method's code */
            method: string;
            reference: string;
            /** Format: date-time */
            paid_at: string;
        };
        SupplierPaymentOutCursorPage: {
            results: components["schemas"]["SupplierPaymentOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        TargetIn: {
            /** Format: uuid */
            variant_id?: string | null;
            /** Format: uuid */
            category_id?: string | null;
            /** Format: uuid */
            branch_id?: string | null;
        };
        TargetOut: {
            /** Format: uuid */
            variant_id: string | null;
            /** Format: uuid */
            category_id: string | null;
            /** Format: uuid */
            branch_id: string | null;
        };
        TaxRateIn: {
            name: string;
            tax_type: components["schemas"]["TaxTypeEnum"];
            /** Format: decimal */
            rate_percent: string;
            /** Format: decimal */
            sd_percent?: string;
            is_inclusive?: boolean;
            status?: components["schemas"]["ActiveInactiveStatusEnum"];
        };
        TaxRateOut: {
            /** Format: uuid */
            id: string;
            name: string;
            tax_type: string;
            /** Format: decimal */
            rate_percent: string;
            /** Format: decimal */
            sd_percent: string;
            is_inclusive: boolean;
            status: string;
        };
        TaxRateOutPage: {
            results: components["schemas"]["TaxRateOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        /**
         * @description * `standard` - Standard
         *     * `reduced` - Reduced
         *     * `zero` - Zero-rated
         *     * `exempt` - Exempt
         * @enum {string}
         */
        TaxTypeEnum: "standard" | "reduced" | "zero" | "exempt";
        TaxTypeRow: {
            tax_type: string;
            /** Format: decimal */
            rate: string;
            /**
             * Format: decimal
             * @description Line totals without VAT and SD
             */
            taxable: string;
            /** Format: decimal */
            sd: string;
            /**
             * Format: decimal
             * @description The lines' VAT before the bill rounding
             */
            vat: string;
        };
        TemplateIn: {
            /**
             * Format: uuid
             * @description Empty: shop
             */
            branch_id?: string | null;
            paper_width: components["schemas"]["PaperWidthEnum"];
            /**
             * @description English only for now (D-040)
             *
             *     * `en` - en
             */
            language: components["schemas"]["LanguageEnum"];
            header_text?: string;
            footer_text?: string;
            show_qr?: boolean;
            layout?: unknown;
        };
        TemplateOut: {
            /**
             * @description Where the values come from
             *
             *     * `branch` - branch
             *     * `shop` - shop
             *     * `default` - default
             */
            level: components["schemas"]["LevelEnum"];
            /** Format: uuid */
            branch_id: string | null;
            paper_width: string;
            language: string;
            header_text: string;
            footer_text: string;
            show_qr: boolean;
            logo_url: string | null;
            layout: unknown;
        };
        TemporaryPasswordOut: {
            /** @description Shown once */
            temporary_password: string;
        };
        TerminalStaffOut: {
            /** Format: uuid */
            user_id: string;
            full_name: string;
        };
        TermsRequest: {
            terms_version: string;
        };
        TopRow: {
            variant: components["schemas"]["DashboardVariant"];
            /**
             * Format: decimal
             * @description Base units
             */
            quantity_sold: string;
            /** Format: decimal */
            sales_total: string;
        };
        /**
         * @description * `percent` - percent
         *     * `amount` - amount
         * @enum {string}
         */
        TypeEnum: "percent" | "amount";
        UnitIn: {
            code: string;
            name: string;
            name_bn?: string;
            allows_decimal?: boolean;
        };
        UnitOut: {
            /** Format: uuid */
            id: string;
            code: string;
            name: string;
            name_bn: string;
            allows_decimal: boolean;
        };
        UnitOutPage: {
            results: components["schemas"]["UnitOut"][];
            count: number;
            /** @description Next page number, or null */
            next: number | null;
        };
        UnitRef: {
            /** Format: uuid */
            id: string;
            code: string;
        };
        UnreadCountOut: {
            count: number;
        };
        UserOut: {
            /** Format: uuid */
            id: string;
            full_name: string;
            phone: string;
            is_platform_admin: boolean;
            must_change_password: boolean;
        };
        UserRef: {
            /** Format: uuid */
            id: string;
            full_name: string;
        };
        ValidateIn: {
            code: string;
            /** Format: uuid */
            customer_id?: string | null;
            lines?: components["schemas"]["ValidateLineIn"][];
        };
        ValidateLineIn: {
            /** Format: uuid */
            variant_id: string;
            /** Format: uuid */
            unit_id: string;
            /** Format: decimal */
            quantity: string;
        };
        ValidateOut: {
            valid: boolean;
            promotion: components["schemas"]["NamedRef"] | null;
            /**
             * Format: decimal
             * @description With lines: what the coupon takes off them
             */
            estimated_discount: string | null;
            /** @description NOT_FOUND, INACTIVE, NOT_STARTED, NOT_NOW, EXPIRED, USED_UP, CUSTOMER_REQUIRED, CUSTOMER_LIMIT or NOT_APPLICABLE */
            reason_code: string | null;
        };
        /**
         * @description * `weight` - weight
         *     * `price` - price
         * @enum {string}
         */
        ValueTypeEnum: "weight" | "price";
        VariantIn: {
            sku: string;
            name?: string;
            option_values?: {
                [key: string]: string;
            };
            /** Format: decimal */
            cost_price?: string;
            /** Format: decimal */
            sale_price: string;
            scale_plu?: string | null;
            barcodes?: string[];
        };
        VariantOut: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            product_id: string;
            sku: string;
            scale_plu: string | null;
            name: string;
            option_values: {
                [key: string]: unknown;
            };
            /**
             * Format: decimal
             * @description Only for roles with product.cost.view (D-085)
             */
            cost_price: string | null;
            /** Format: decimal */
            sale_price: string;
            is_default: boolean;
            status: string;
            barcodes: components["schemas"]["BarcodeOut"][];
            conversions: components["schemas"]["ConversionOut"][];
            combo_items: components["schemas"]["ComboItemOut"][];
        };
        VariantOutCursorPage: {
            results: components["schemas"]["VariantOut"][];
            /** @description Cursor of the next page, or null */
            next: string | null;
        };
        VariantRef: {
            /** Format: uuid */
            id: string;
            sku: string;
            name: string;
            /** Format: uuid */
            product_id: string;
            product_name: string;
            product_name_bn: string;
            unit_code: string;
        };
        VatOut: {
            month: string;
            register: string;
            vat_regime: components["schemas"]["VatRegimeEnum"];
            /** @description register=summary (Mushak 9.1) */
            summary: components["schemas"]["VatSummary"] | null;
            /** @description register=sales (Mushak 6.2) */
            sales: components["schemas"]["SalesRegisterRow"][] | null;
            /** @description register=purchases (Mushak 6.1) */
            purchases: components["schemas"]["PurchaseRegisterRow"][] | null;
        };
        /**
         * @description * `standard` - standard
         *     * `reduced_no_credit` - reduced_no_credit
         *     * `turnover_tax` - turnover_tax
         *     * `exempt` - exempt
         * @enum {string}
         */
        VatRegimeEnum: "standard" | "reduced_no_credit" | "turnover_tax" | "exempt";
        VatSummary: {
            bills_count: number;
            /**
             * Format: decimal
             * @description Bill totals
             */
            sales_total: string;
            /** @description Empty in the exempt regime */
            sales_by_tax_type: components["schemas"]["TaxTypeRow"][];
            /** Format: decimal */
            sd_total: string;
            /**
             * Format: decimal
             * @description VAT on the bills, rounded once per bill (D-026)
             */
            sales_vat_total: string;
            /**
             * Format: decimal
             * @description sales_vat_total less the lines' VAT
             */
            vat_rounding: string;
            returns_count: number;
            /** Format: decimal */
            returns_total: string;
            /** Format: decimal */
            returns_sd: string;
            /**
             * Format: decimal
             * @description VAT refunded on returns (credit notes, Mushak 6.7)
             */
            returns_vat: string;
            receipts_count: number;
            /** Format: decimal */
            purchase_value: string;
            /**
             * Format: decimal
             * @description VAT on supplier invoices received (B2-10)
             */
            purchase_vat_total: string;
            /**
             * Format: decimal
             * @description Standard regime only (D-060)
             */
            input_credit: string | null;
            /**
             * Format: decimal
             * @description Standard and reduced regimes; null for turnover tax and exempt
             */
            net_vat_payable: string | null;
            /** Format: decimal */
            net_sd_payable: string;
            /**
             * Format: decimal
             * @description Bill totals less refunds
             */
            turnover: string;
            /** Format: decimal */
            turnover_tax_percent: string | null;
            /**
             * Format: decimal
             * @description Turnover-tax regime only
             */
            turnover_tax: string | null;
        };
        /**
         * @description * `failed` - failed
         * @enum {string}
         */
        VerificationStatusEnum: "failed";
        VoidIn: {
            reason: string;
            /**
             * Format: uuid
             * @description Needed unless the role holds sale.void without approval
             */
            approval_id?: string | null;
        };
        Warning: {
            code: string;
            message: string;
        };
        /** @description The frozen snapshot plus what a printout needs (shop, branch, register, cashier, times). */
        ZReportOut: {
            /** Format: uuid */
            shift_id: string;
            shop: components["schemas"]["_Ref"];
            branch: components["schemas"]["_Ref"];
            register: components["schemas"]["_Ref"];
            cashier: components["schemas"]["_UserRef"];
            /** Format: date-time */
            opened_at: string;
            /** Format: date-time */
            closed_at: string;
            /** Format: date-time */
            generated_at: string;
            summary: components["schemas"]["ZReportSummaryOut"];
        };
        /** @description The D-038 keys plus failed_payments (D-042); amounts are decimal strings. */
        ZReportSummaryOut: {
            opening_cash: string;
            sales_count: number;
            sales_total: string;
            by_payment_method: components["schemas"]["_MethodAmount"][];
            returns_total: string;
            voids_count: number;
            voids_total: string;
            cash_in: string;
            cash_out: string;
            drawer_expenses: string;
            drawer_supplier_payments: string;
            due_collections: string;
            failed_payments: string;
            tax_total: string;
            expected_cash: string;
            counted_cash: string;
            cash_difference: string;
        };
        _Actor: {
            /** Format: uuid */
            id: string;
            full_name: string;
        };
        _ContextRole: {
            /** Format: uuid */
            id: string;
            name: string;
            /** Format: decimal */
            max_discount_percent: string;
            is_owner: boolean;
        };
        _ContextShop: {
            /** Format: uuid */
            id: string;
            name: string;
            name_bn: string;
            type: string;
            currency_code: string;
            timezone: string;
            default_language: string;
            enabled_modules: {
                [key: string]: unknown;
            };
            bin_number: string;
            terms_accepted: boolean;
        };
        _IdName: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        _MemberUser: {
            /** Format: uuid */
            id: string;
            full_name: string;
            phone: string;
            /** Format: email */
            email: string | null;
        };
        _MethodAmount: {
            method: string;
            amount: string;
        };
        _OwnerOut: {
            /** Format: uuid */
            user_id: string;
            full_name: string;
            phone: string;
        };
        _Ref: {
            /** Format: uuid */
            id: string;
            name: string;
        };
        _RegisterRef: {
            /** Format: uuid */
            id: string;
            name: string;
            /** Format: uuid */
            branch_id: string;
        };
        _ShopRef: {
            /** Format: uuid */
            id: string;
            name: string;
            type: string;
        };
        _ShopTypeRef: {
            /** Format: uuid */
            id: string;
            code: string;
            name: string;
        };
        _UnitRef: {
            /** Format: uuid */
            id: string;
            code: string;
            allows_decimal: boolean;
        };
        _UserRef: {
            /** Format: uuid */
            id: string;
            full_name: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    adjustment_reasons_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReasonOutPage"];
                };
            };
        };
    };
    adjustment_reasons_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReasonIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ReasonIn"];
                "multipart/form-data": components["schemas"]["ReasonIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReasonOut"];
                };
            };
        };
    };
    adjustment_reasons_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                reason_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedReasonIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedReasonIn"];
                "multipart/form-data": components["schemas"]["PatchedReasonIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReasonOut"];
                };
            };
        };
    };
    adjustments_list: {
        parameters: {
            query?: {
                branch_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                date_from?: string;
                /** @description Inclusive */
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                /**
                 * @description * `draft` - draft
                 *     * `posted` - posted
                 */
                status?: "draft" | "posted";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdjustmentOutCursorPage"];
                };
            };
        };
    };
    adjustments_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdjustmentIn"];
                "application/x-www-form-urlencoded": components["schemas"]["AdjustmentIn"];
                "multipart/form-data": components["schemas"]["AdjustmentIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdjustmentOut"];
                };
            };
        };
    };
    adjustments_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                adjustment_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdjustmentOut"];
                };
            };
        };
    };
    adjustments_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                adjustment_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["ApprovalIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ApprovalIn"];
                "multipart/form-data": components["schemas"]["ApprovalIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdjustmentOut"];
                };
            };
        };
    };
    approvals_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["ApprovalRequest"];
                "multipart/form-data": components["schemas"]["ApprovalRequest"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ApprovalOut"];
                };
            };
        };
    };
    approvals_managers: {
        parameters: {
            query: {
                /**
                 * @description * `discount_over_limit` - discount_over_limit
                 *     * `void_sale` - void_sale
                 *     * `return` - return
                 *     * `return_window` - return_window
                 *     * `credit_limit` - credit_limit
                 *     * `stock_adjustment` - stock_adjustment
                 *     * `stock_count` - stock_count
                 *     * `cash_out` - cash_out
                 *     * `payment_failed` - payment_failed
                 *     * `supplier_payment` - supplier_payment
                 *     * `supplier_overpay` - supplier_overpay
                 *     * `purchase_return` - purchase_return
                 */
                action: "discount_over_limit" | "void_sale" | "return" | "return_window" | "credit_limit" | "stock_adjustment" | "stock_count" | "cash_out" | "payment_failed" | "supplier_payment" | "supplier_overpay" | "purchase_return";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ManagerOut"][];
                };
            };
        };
    };
    attribute_definitions_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AttributeOutPage"];
                };
            };
        };
    };
    attribute_definitions_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AttributeIn"];
                "application/x-www-form-urlencoded": components["schemas"]["AttributeIn"];
                "multipart/form-data": components["schemas"]["AttributeIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AttributeOut"];
                };
            };
        };
    };
    attribute_definitions_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    attribute_definitions_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedAttributeIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedAttributeIn"];
                "multipart/form-data": components["schemas"]["PatchedAttributeIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AttributeOut"];
                };
            };
        };
    };
    audit_logs_list: {
        parameters: {
            query?: {
                action?: string;
                actor_user_id?: string;
                branch_id?: string;
                /** @description The pagination cursor value. */
                cursor?: string;
                /** @description In the shop's time zone */
                date_from?: string;
                /** @description In the shop's time zone */
                date_to?: string;
                entity_id?: string;
                entity_type?: string;
                /** @description Number of results to return per page. */
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginatedAuditLogOutList"];
                };
            };
        };
    };
    auth_change_password: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChangePasswordRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["ChangePasswordRequest"];
                "multipart/form-data": components["schemas"]["ChangePasswordRequest"];
            };
        };
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    auth_context: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContextRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["ContextRequest"];
                "multipart/form-data": components["schemas"]["ContextRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MeResponse"];
                };
            };
        };
    };
    auth_device_check: {
        parameters: {
            query?: never;
            header: {
                /** @description The register's secret device code (D-033). */
                "X-Device-Id": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeviceCheckResponse"];
                };
            };
        };
    };
    auth_login: {
        parameters: {
            query?: never;
            header?: {
                /** @description `web` (default): the token is set as a cookie. `native`: it is also returned. */
                "X-Client-Type"?: "native" | "web";
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["LoginRequest"];
                "multipart/form-data": components["schemas"]["LoginRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResponse"];
                };
            };
        };
    };
    auth_logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    auth_logout_all: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    auth_me: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MeResponse"];
                };
            };
        };
    };
    auth_memberships: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MembershipOut"][];
                };
            };
        };
    };
    auth_set_pin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SetPinRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["SetPinRequest"];
                "multipart/form-data": components["schemas"]["SetPinRequest"];
            };
        };
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    auth_pin_login: {
        parameters: {
            query?: never;
            header: {
                /** @description `web` (default): the token is set as a cookie. `native`: it is also returned. */
                "X-Client-Type"?: "native" | "web";
                /** @description The register's secret device code (D-033). */
                "X-Device-Id": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PinLoginRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["PinLoginRequest"];
                "multipart/form-data": components["schemas"]["PinLoginRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MeResponse"];
                };
            };
        };
    };
    auth_terminal_staff: {
        parameters: {
            query?: never;
            header: {
                /** @description The register's secret device code (D-033). */
                "X-Device-Id": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TerminalStaffOut"][];
                };
            };
        };
    };
    auth_verify_pin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PinRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["PinRequest"];
                "multipart/form-data": components["schemas"]["PinRequest"];
            };
        };
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    barcodes_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                barcode_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    branch_variants_list: {
        parameters: {
            query: {
                branch_id: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                product_id?: string;
                variant_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BranchVariantOutCursorPage"];
                };
            };
        };
    };
    branch_variants_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BranchVariantIn"];
                "application/x-www-form-urlencoded": components["schemas"]["BranchVariantIn"];
                "multipart/form-data": components["schemas"]["BranchVariantIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BranchVariantOut"];
                };
            };
        };
    };
    branches_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
                q?: string;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BranchOutPage"];
                };
            };
        };
    };
    branches_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BranchIn"];
                "application/x-www-form-urlencoded": components["schemas"]["BranchIn"];
                "multipart/form-data": components["schemas"]["BranchIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BranchOut"];
                };
            };
        };
    };
    branches_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                branch_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedBranchIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedBranchIn"];
                "multipart/form-data": components["schemas"]["PatchedBranchIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BranchOut"];
                };
            };
        };
    };
    brands_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BrandOutPage"];
                };
            };
        };
    };
    brands_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BrandIn"];
                "application/x-www-form-urlencoded": components["schemas"]["BrandIn"];
                "multipart/form-data": components["schemas"]["BrandIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BrandOut"];
                };
            };
        };
    };
    brands_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    brands_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedBrandIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedBrandIn"];
                "multipart/form-data": components["schemas"]["PatchedBrandIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BrandOut"];
                };
            };
        };
    };
    categories_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
                parent_id?: string;
                q?: string;
                /** @description Nested output */
                tree?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CategoryOutPage"];
                };
            };
        };
    };
    categories_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CategoryIn"];
                "application/x-www-form-urlencoded": components["schemas"]["CategoryIn"];
                "multipart/form-data": components["schemas"]["CategoryIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CategoryOut"];
                };
            };
        };
    };
    categories_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    categories_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedCategoryIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedCategoryIn"];
                "multipart/form-data": components["schemas"]["PatchedCategoryIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CategoryOut"];
                };
            };
        };
    };
    conversions_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                conversion_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    conversions_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                conversion_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedConversionUpdate"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedConversionUpdate"];
                "multipart/form-data": components["schemas"]["PatchedConversionUpdate"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConversionOut"];
                };
            };
        };
    };
    counts_list: {
        parameters: {
            query?: {
                branch_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                /**
                 * @description * `in_progress` - in_progress
                 *     * `completed` - completed
                 */
                status?: "in_progress" | "completed";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CountOutCursorPage"];
                };
            };
        };
    };
    counts_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["CountIn"];
                "application/x-www-form-urlencoded": components["schemas"]["CountIn"];
                "multipart/form-data": components["schemas"]["CountIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CountOut"];
                };
            };
        };
    };
    counts_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                count_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CountOut"];
                };
            };
        };
    };
    counts_complete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                count_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["ApprovalIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ApprovalIn"];
                "multipart/form-data": components["schemas"]["ApprovalIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CountOut"];
                };
            };
        };
    };
    counts_items_put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                count_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CountedItemsIn"];
                "application/x-www-form-urlencoded": components["schemas"]["CountedItemsIn"];
                "multipart/form-data": components["schemas"]["CountedItemsIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CountOut"];
                };
            };
        };
    };
    coupons_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                promotion_id?: string;
                /** @description Part of the code */
                q?: string;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CouponOutCursorPage"];
                };
            };
        };
    };
    coupons_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CouponIn"];
                "application/x-www-form-urlencoded": components["schemas"]["CouponIn"];
                "multipart/form-data": components["schemas"]["CouponIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CouponOut"];
                };
            };
        };
    };
    coupons_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                coupon_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CouponOut"];
                };
            };
        };
    };
    coupons_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                coupon_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deactivated */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    coupons_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                coupon_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedCouponPatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedCouponPatch"];
                "multipart/form-data": components["schemas"]["PatchedCouponPatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CouponOut"];
                };
            };
        };
    };
    coupons_redemptions: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
            };
            header?: never;
            path: {
                coupon_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RedemptionOutCursorPage"];
                };
            };
        };
    };
    coupons_validate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ValidateIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ValidateIn"];
                "multipart/form-data": components["schemas"]["ValidateIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ValidateOut"];
                };
            };
        };
    };
    customer_groups_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerGroupOutPage"];
                };
            };
        };
    };
    customer_groups_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CustomerGroupIn"];
                "application/x-www-form-urlencoded": components["schemas"]["CustomerGroupIn"];
                "multipart/form-data": components["schemas"]["CustomerGroupIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerGroupOut"];
                };
            };
        };
    };
    customer_groups_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                group_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerGroupOut"];
                };
            };
        };
    };
    customer_groups_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                group_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    customer_groups_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                group_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedCustomerGroupIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedCustomerGroupIn"];
                "multipart/form-data": components["schemas"]["PatchedCustomerGroupIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerGroupOut"];
                };
            };
        };
    };
    customer_groups_prices_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                group_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GroupPriceOut"][];
                };
            };
        };
    };
    customer_groups_prices_put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                group_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GroupPricesIn"];
                "application/x-www-form-urlencoded": components["schemas"]["GroupPricesIn"];
                "multipart/form-data": components["schemas"]["GroupPricesIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GroupPricesOut"];
                };
            };
        };
    };
    customers_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                group_id?: string;
                has_due?: boolean | null;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                q?: string;
                /**
                 * @description Without it, deleted customers are left out
                 *
                 *     * `active` - active
                 *     * `inactive` - inactive
                 *     * `deleted` - deleted
                 */
                status?: "active" | "inactive" | "deleted";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerOutCursorPage"];
                };
            };
        };
    };
    customers_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CustomerIn"];
                "application/x-www-form-urlencoded": components["schemas"]["CustomerIn"];
                "multipart/form-data": components["schemas"]["CustomerIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerOut"];
                };
            };
        };
    };
    customers_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerOut"];
                };
            };
        };
    };
    customers_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedCustomerPatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedCustomerPatch"];
                "multipart/form-data": components["schemas"]["PatchedCustomerPatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerOut"];
                };
            };
        };
    };
    customers_anonymize: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AnonymizeIn"];
                "application/x-www-form-urlencoded": components["schemas"]["AnonymizeIn"];
                "multipart/form-data": components["schemas"]["AnonymizeIn"];
            };
        };
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    due_collections_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
            };
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DueCollectionOutCursorPage"];
                };
            };
        };
    };
    due_collections_create: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DueCollectionIn"];
                "application/x-www-form-urlencoded": components["schemas"]["DueCollectionIn"];
                "multipart/form-data": components["schemas"]["DueCollectionIn"];
            };
        };
        responses: {
            /** @description Repeated client_request_id */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DueCollectionCreated"];
                };
            };
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DueCollectionCreated"];
                };
            };
        };
    };
    customers_ledger: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                date_from?: string;
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
            };
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerOutCursorPage"];
                };
            };
        };
    };
    customers_loyalty: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
            };
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoyaltyOutCursorPage"];
                };
            };
        };
    };
    customers_loyalty_adjust: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoyaltyAdjustIn"];
                "application/x-www-form-urlencoded": components["schemas"]["LoyaltyAdjustIn"];
                "multipart/form-data": components["schemas"]["LoyaltyAdjustIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoyaltyAdjustOut"];
                };
            };
        };
    };
    customers_sales: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
            };
            header?: never;
            path: {
                customer_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaleSummaryOutCursorPage"];
                };
            };
        };
    };
    customers_dues: {
        parameters: {
            query?: {
                min_amount?: string;
                overdue_days?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DueOutCursorPage"];
                };
            };
        };
    };
    customers_lookup: {
        parameters: {
            query?: {
                phone?: string;
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CustomerLookupOut"][];
                };
            };
        };
    };
    expense_categories_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpenseCategoryOutPage"];
                };
            };
        };
    };
    expense_categories_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExpenseCategoryIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ExpenseCategoryIn"];
                "multipart/form-data": components["schemas"]["ExpenseCategoryIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpenseCategoryOut"];
                };
            };
        };
    };
    expense_categories_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                category_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    expense_categories_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                category_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedExpenseCategoryPatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedExpenseCategoryPatch"];
                "multipart/form-data": components["schemas"]["PatchedExpenseCategoryPatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpenseCategoryOut"];
                };
            };
        };
    };
    expenses_list: {
        parameters: {
            query?: {
                branch_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                date_from?: string;
                date_to?: string;
                expense_category_id?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpenseOutCursorPage"];
                };
            };
        };
    };
    expenses_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExpenseIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ExpenseIn"];
                "multipart/form-data": components["schemas"]["ExpenseIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpenseOut"];
                };
            };
        };
    };
    expenses_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                expense_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpenseOut"];
                };
            };
        };
    };
    expenses_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                expense_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    expenses_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                expense_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedExpensePatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedExpensePatch"];
                "multipart/form-data": components["schemas"]["PatchedExpensePatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpenseOut"];
                };
            };
        };
    };
    gift_cards_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                customer_id?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                /** @description Part of the code */
                q?: string;
                /**
                 * @description * `active` - active
                 *     * `used` - used
                 *     * `expired` - expired
                 *     * `cancelled` - cancelled
                 */
                status?: "active" | "used" | "expired" | "cancelled";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GiftCardOutCursorPage"];
                };
            };
        };
    };
    gift_cards_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GiftCardIn"];
                "application/x-www-form-urlencoded": components["schemas"]["GiftCardIn"];
                "multipart/form-data": components["schemas"]["GiftCardIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GiftCardDetailOut"];
                };
            };
        };
    };
    gift_cards_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                card_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GiftCardDetailOut"];
                };
            };
        };
    };
    gift_cards_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                card_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedGiftCardPatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedGiftCardPatch"];
                "multipart/form-data": components["schemas"]["PatchedGiftCardPatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GiftCardDetailOut"];
                };
            };
        };
    };
    gift_cards_by_code: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                code: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GiftCardByCodeOut"];
                };
            };
        };
    };
    goods_receipts_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                date_from?: string;
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                purchase_order_id?: string;
                supplier_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GROutCursorPage"];
                };
            };
        };
    };
    goods_receipts_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GRIn"];
                "application/x-www-form-urlencoded": components["schemas"]["GRIn"];
                "multipart/form-data": components["schemas"]["GRIn"];
            };
        };
        responses: {
            /** @description Repeated client_request_id */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GROut"];
                };
            };
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GROut"];
                };
            };
        };
    };
    goods_receipts_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                receipt_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GROut"];
                };
            };
        };
    };
    health_live: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthLive"];
                };
            };
        };
    };
    health_ready: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthReady"];
                };
            };
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthReady"];
                };
            };
        };
    };
    jobs_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                job_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobOut"];
                };
            };
        };
    };
    labels_data: {
        parameters: {
            query: {
                copies?: number;
                /** @description Comma-separated variant ids, at most 200 */
                variant_ids: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LabelOut"][];
                };
            };
        };
    };
    members_list: {
        parameters: {
            query?: {
                branch_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                q?: string;
                role_id?: string;
                /**
                 * @description * `active` - Active
                 *     * `suspended` - Suspended
                 *     * `removed` - Removed
                 */
                status?: "active" | "suspended" | "removed";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MemberOutCursorPage"];
                };
            };
        };
    };
    members_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MemberCreate"];
                "application/x-www-form-urlencoded": components["schemas"]["MemberCreate"];
                "multipart/form-data": components["schemas"]["MemberCreate"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MemberOut"];
                };
            };
        };
    };
    members_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MemberOut"];
                };
            };
        };
    };
    members_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    members_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedMemberUpdate"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedMemberUpdate"];
                "multipart/form-data": components["schemas"]["PatchedMemberUpdate"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MemberOut"];
                };
            };
        };
    };
    members_set_pin: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MemberPin"];
                "application/x-www-form-urlencoded": components["schemas"]["MemberPin"];
                "multipart/form-data": components["schemas"]["MemberPin"];
            };
        };
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    members_reset_password: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemporaryPasswordOut"];
                };
            };
        };
    };
    members_unlock_pin: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                member_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    notifications_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                is_read?: boolean | null;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                /**
                 * @description * `low_stock` - low_stock
                 *     * `expiry` - expiry
                 *     * `due_overdue` - due_overdue
                 *     * `shift_difference` - shift_difference
                 *     * `system` - system
                 */
                notification_type?: "low_stock" | "expiry" | "due_overdue" | "shift_difference" | "system";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationOutCursorPage"];
                };
            };
        };
    };
    notifications_read: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                notification_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReadOut"];
                };
            };
        };
    };
    notifications_read_all: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    notifications_unread_count: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnreadCountOut"];
                };
            };
        };
    };
    payment_methods_list: {
        parameters: {
            query?: {
                is_active?: boolean | null;
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentMethodOutPage"];
                };
            };
        };
    };
    payment_methods_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PaymentMethodIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PaymentMethodIn"];
                "multipart/form-data": components["schemas"]["PaymentMethodIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentMethodOut"];
                };
            };
        };
    };
    payment_methods_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                method_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedPaymentMethodPatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedPaymentMethodPatch"];
                "multipart/form-data": components["schemas"]["PatchedPaymentMethodPatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentMethodOut"];
                };
            };
        };
    };
    payments_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                payment_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedPaymentFailIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedPaymentFailIn"];
                "multipart/form-data": components["schemas"]["PatchedPaymentFailIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FailedPaymentOut"];
                };
            };
        };
    };
    permissions_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PermissionOutPage"];
                };
            };
        };
    };
    platform_shop_types_list: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopTypeOut"][];
                };
            };
        };
    };
    platform_shop_types_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shop_type_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedShopTypeUpdate"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedShopTypeUpdate"];
                "multipart/form-data": components["schemas"]["PatchedShopTypeUpdate"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopTypeOut"];
                };
            };
        };
    };
    platform_shops_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                q?: string;
                shop_type_id?: string | null;
                /**
                 * @description * `active` - active
                 *     * `suspended` - suspended
                 */
                status?: "active" | "suspended" | "";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopListItemCursorPage"];
                };
            };
        };
    };
    platform_shops_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ShopCreateRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["ShopCreateRequest"];
                "multipart/form-data": components["schemas"]["ShopCreateRequest"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopCreated"];
                };
            };
        };
    };
    platform_shops_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shop_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopDetail"];
                };
            };
        };
    };
    platform_shops_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shop_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedShopUpdateRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedShopUpdateRequest"];
                "multipart/form-data": components["schemas"]["PatchedShopUpdateRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopDetail"];
                };
            };
        };
    };
    platform_shops_add_owner: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shop_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OwnerRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["OwnerRequest"];
                "multipart/form-data": components["schemas"]["OwnerRequest"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerMembershipOut"];
                };
            };
        };
    };
    platform_shops_reactivate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shop_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopDetail"];
                };
            };
        };
    };
    platform_shops_suspend: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shop_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReasonRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["ReasonRequest"];
                "multipart/form-data": components["schemas"]["ReasonRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopDetail"];
                };
            };
        };
    };
    platform_users_reset_password: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResetPasswordRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["ResetPasswordRequest"];
                "multipart/form-data": components["schemas"]["ResetPasswordRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemporaryPasswordOut"];
                };
            };
        };
    };
    platform_users_unlock: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PhoneRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["PhoneRequest"];
                "multipart/form-data": components["schemas"]["PhoneRequest"];
            };
        };
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    products_list: {
        parameters: {
            query?: {
                brand_id?: string;
                category_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                has_expiry?: boolean | null;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                /**
                 * @description * `simple` - Simple
                 *     * `variable` - With variants
                 *     * `combo` - Combo
                 *     * `service` - Service
                 */
                product_type?: "simple" | "variable" | "combo" | "service";
                q?: string;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
                track_batches?: boolean | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductOutCursorPage"];
                };
            };
        };
    };
    products_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductCreate"];
                "application/x-www-form-urlencoded": components["schemas"]["ProductCreate"];
                "multipart/form-data": components["schemas"]["ProductCreate"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductOut"];
                };
            };
        };
    };
    products_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                product_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductOut"];
                };
            };
        };
    };
    products_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                product_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    products_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                product_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedProductUpdate"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedProductUpdate"];
                "multipart/form-data": components["schemas"]["PatchedProductUpdate"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProductOut"];
                };
            };
        };
    };
    products_image: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                product_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["ImageIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImageOut"];
                };
            };
        };
    };
    variants_create: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                product_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VariantIn"];
                "application/x-www-form-urlencoded": components["schemas"]["VariantIn"];
                "multipart/form-data": components["schemas"]["VariantIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VariantOut"];
                };
            };
        };
    };
    products_export: {
        parameters: {
            query: {
                brand_id?: string;
                category_id?: string;
                /**
                 * @description * `csv` - CSV
                 *     * `xlsx` - Excel
                 */
                format: "csv" | "xlsx";
                has_expiry?: boolean | null;
                /**
                 * @description * `simple` - Simple
                 *     * `variable` - With variants
                 *     * `combo` - Combo
                 *     * `service` - Service
                 */
                product_type?: "simple" | "variable" | "combo" | "service";
                q?: string;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
                track_batches?: boolean | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A CSV or Excel (.xlsx) file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/octet-stream": string;
                };
            };
        };
    };
    products_import: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["ImportIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportOut"];
                };
            };
        };
    };
    products_import_template: {
        parameters: {
            query: {
                /**
                 * @description * `csv` - CSV
                 *     * `xlsx` - Excel
                 */
                format: "csv" | "xlsx";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A CSV or Excel (.xlsx) file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/octet-stream": string;
                };
            };
        };
    };
    promotions_list: {
        parameters: {
            query?: {
                /** @description On at some time that day */
                active_on?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                /** @description Part of the name */
                q?: string;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PromotionOutCursorPage"];
                };
            };
        };
    };
    promotions_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PromotionIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PromotionIn"];
                "multipart/form-data": components["schemas"]["PromotionIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PromotionOut"];
                };
            };
        };
    };
    promotions_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                promotion_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PromotionOut"];
                };
            };
        };
    };
    promotions_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                promotion_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deactivated */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    promotions_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                promotion_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedPromotionPatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedPromotionPatch"];
                "multipart/form-data": components["schemas"]["PatchedPromotionPatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PromotionOut"];
                };
            };
        };
    };
    promotions_active: {
        parameters: {
            query?: {
                /** @description Default: the session's branch */
                branch_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActivePromotionOut"][];
                };
            };
        };
    };
    purchase_orders_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                date_from?: string;
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                /**
                 * @description * `draft` - draft
                 *     * `sent` - sent
                 *     * `partially_received` - partially_received
                 *     * `received` - received
                 *     * `cancelled` - cancelled
                 */
                status?: "draft" | "sent" | "partially_received" | "received" | "cancelled";
                supplier_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["POOutCursorPage"];
                };
            };
        };
    };
    purchase_orders_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["POIn"];
                "application/x-www-form-urlencoded": components["schemas"]["POIn"];
                "multipart/form-data": components["schemas"]["POIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["POOut"];
                };
            };
        };
    };
    purchase_orders_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                order_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["POOut"];
                };
            };
        };
    };
    purchase_orders_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                order_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedPOPatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedPOPatch"];
                "multipart/form-data": components["schemas"]["PatchedPOPatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["POOut"];
                };
            };
        };
    };
    purchase_orders_cancel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                order_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["POOut"];
                };
            };
        };
    };
    purchase_orders_print: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                order_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["POPrintOut"];
                };
            };
        };
    };
    purchase_orders_send: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                order_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["POOut"];
                };
            };
        };
    };
    purchase_returns_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                date_from?: string;
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                supplier_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PROutCursorPage"];
                };
            };
        };
    };
    purchase_returns_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PRIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PRIn"];
                "multipart/form-data": components["schemas"]["PRIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PROut"];
                };
            };
        };
    };
    purchase_returns_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                return_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PROut"];
                };
            };
        };
    };
    receipt_templates_get: {
        parameters: {
            query?: {
                /** @description Empty: shop */
                branch_id?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemplateOut"];
                };
            };
        };
    };
    receipt_templates_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TemplateIn"];
                "application/x-www-form-urlencoded": components["schemas"]["TemplateIn"];
                "multipart/form-data": components["schemas"]["TemplateIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TemplateOut"];
                };
            };
        };
    };
    receipt_templates_logo: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["LogoIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LogoOut"];
                };
            };
        };
    };
    registers_list: {
        parameters: {
            query?: {
                branch_id?: string;
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegisterOutPage"];
                };
            };
        };
    };
    registers_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegisterIn"];
                "application/x-www-form-urlencoded": components["schemas"]["RegisterIn"];
                "multipart/form-data": components["schemas"]["RegisterIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegisterCreated"];
                };
            };
        };
    };
    registers_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                register_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedRegisterIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedRegisterIn"];
                "multipart/form-data": components["schemas"]["PatchedRegisterIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegisterOut"];
                };
            };
        };
    };
    registers_rotate_device: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                register_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeviceCodeOut"];
                };
            };
        };
    };
    reports_export: {
        parameters: {
            query: {
                /**
                 * @description * `pdf` - pdf
                 *     * `xlsx` - xlsx
                 */
                format: "pdf" | "xlsx";
            };
            header?: never;
            path: {
                /** @description Which report */
                name: "dues" | "expiry" | "profit-loss" | "sales" | "sales-breakdown" | "stock" | "top-products" | "vat";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A PDF or Excel (.xlsx) file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string;
                };
            };
        };
    };
    reports_dashboard: {
        parameters: {
            query?: {
                /** @description Default: all yours */
                branch_id?: string | null;
                /** @description Default: today, shop time zone */
                date?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DashboardOut"];
                };
            };
        };
    };
    reports_dues: {
        parameters: {
            query: {
                /** @description End of that day; default today */
                as_of?: string;
                /**
                 * @description * `customer` - customer
                 *     * `supplier` - supplier
                 */
                type: "customer" | "supplier";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DuesOut"];
                };
            };
        };
    };
    reports_expiry: {
        parameters: {
            query?: {
                /** @description Default: all yours */
                branch_id?: string | null;
                include_expired?: boolean;
                /** @description Default: expiry_warning_days (30) */
                within_days?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpiryRow"][];
                };
            };
        };
    };
    reports_top_products: {
        parameters: {
            query: {
                /** @description Default: all yours */
                branch_id?: string | null;
                date_from: string;
                date_to: string;
                limit?: number;
                /**
                 * @description * `best` - best
                 *     * `worst` - worst
                 */
                order: "best" | "worst";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TopRow"][];
                };
            };
        };
    };
    reports_profit_loss: {
        parameters: {
            query: {
                /** @description Default: all yours */
                branch_id?: string | null;
                date_from: string;
                date_to: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProfitLossOut"];
                };
            };
        };
    };
    reports_sales: {
        parameters: {
            query: {
                /** @description Default: all yours */
                branch_id?: string | null;
                cashier_id?: string | null;
                date_from: string;
                date_to: string;
                /**
                 * @description * `day` - day
                 *     * `week` - week
                 *     * `month` - month
                 */
                group_by: "day" | "week" | "month";
                payment_method_id?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SalesReportOut"];
                };
            };
        };
    };
    reports_sales_breakdown: {
        parameters: {
            query: {
                /** @description Default: all yours */
                branch_id?: string | null;
                /**
                 * @description * `product` - product
                 *     * `category` - category
                 *     * `cashier` - cashier
                 *     * `branch` - branch
                 *     * `payment_method` - payment_method
                 */
                by: "product" | "category" | "cashier" | "branch" | "payment_method";
                date_from: string;
                date_to: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BreakdownOut"];
                };
            };
        };
    };
    reports_stock: {
        parameters: {
            query?: {
                /** @description End of that day; default now */
                as_of?: string;
                /** @description Default: all yours */
                branch_id?: string | null;
                category_id?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StockReportOut"];
                };
            };
        };
    };
    reports_vat: {
        parameters: {
            query: {
                /** @description Default: all yours */
                branch_id?: string | null;
                /** @description YYYY-MM */
                month: string;
                /**
                 * @description * `summary` - summary
                 *     * `sales` - sales
                 *     * `purchases` - purchases
                 */
                register?: "summary" | "sales" | "purchases";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VatOut"];
                };
            };
        };
    };
    returns_list: {
        parameters: {
            query?: {
                branch_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description In the shop's time zone */
                date_from?: string;
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                sale_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReturnSummaryOutCursorPage"];
                };
            };
        };
    };
    returns_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReturnCreateIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ReturnCreateIn"];
                "multipart/form-data": components["schemas"]["ReturnCreateIn"];
            };
        };
        responses: {
            /** @description Repeated client_request_id */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReturnOut"];
                };
            };
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReturnOut"];
                };
            };
        };
    };
    returns_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                return_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReturnOut"];
                };
            };
        };
    };
    returns_slip: {
        parameters: {
            query?: {
                /** @description * `en` - en */
                lang?: "en";
            };
            header?: never;
            path: {
                return_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SlipOut"];
                };
            };
        };
    };
    roles_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoleOutPage"];
                };
            };
        };
    };
    roles_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RoleIn"];
                "application/x-www-form-urlencoded": components["schemas"]["RoleIn"];
                "multipart/form-data": components["schemas"]["RoleIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoleOut"];
                };
            };
        };
    };
    roles_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                role_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoleOut"];
                };
            };
        };
    };
    roles_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                role_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    roles_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                role_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedRoleIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedRoleIn"];
                "multipart/form-data": components["schemas"]["PatchedRoleIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoleOut"];
                };
            };
        };
    };
    sales_list: {
        parameters: {
            query?: {
                /** @description Exact bill number */
                bill_no?: string;
                branch_id?: string;
                cashier_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                customer_id?: string;
                /** @description Sale day, shop time zone */
                date_from?: string;
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                /** @description Only my sales */
                mine?: boolean;
                /** @description Part of the bill number or customer name/phone */
                q?: string;
                shift_id?: string;
                /**
                 * @description * `held` - held
                 *     * `completed` - completed
                 *     * `voided` - voided
                 *     * `partially_returned` - partially_returned
                 *     * `returned` - returned
                 */
                status?: "held" | "completed" | "voided" | "partially_returned" | "returned";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaleSummaryOutCursorPage"];
                };
            };
        };
    };
    sales_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaleCreateIn"];
                "application/x-www-form-urlencoded": components["schemas"]["SaleCreateIn"];
                "multipart/form-data": components["schemas"]["SaleCreateIn"];
            };
        };
        responses: {
            /** @description Repeated client_request_id */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaleOut"];
                };
            };
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaleOut"];
                };
            };
        };
    };
    sales_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sale_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaleOut"];
                };
            };
        };
    };
    sales_update_held: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sale_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaleUpdateIn"];
                "application/x-www-form-urlencoded": components["schemas"]["SaleUpdateIn"];
                "multipart/form-data": components["schemas"]["SaleUpdateIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaleOut"];
                };
            };
        };
    };
    sales_discard_held: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sale_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    sales_complete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sale_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaleCompleteIn"];
                "application/x-www-form-urlencoded": components["schemas"]["SaleCompleteIn"];
                "multipart/form-data": components["schemas"]["SaleCompleteIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaleOut"];
                };
            };
        };
    };
    receipts_get: {
        parameters: {
            query?: {
                /** @description * `en` - en */
                lang?: "en";
            };
            header?: never;
            path: {
                sale_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReceiptOut"];
                };
            };
        };
    };
    receipts_printed: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sale_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PrintedOut"];
                };
            };
        };
    };
    sales_returnable: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sale_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReturnableOut"];
                };
            };
        };
    };
    sales_void: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sale_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VoidIn"];
                "application/x-www-form-urlencoded": components["schemas"]["VoidIn"];
                "multipart/form-data": components["schemas"]["VoidIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaleOut"];
                };
            };
        };
    };
    sales_preview: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PreviewIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PreviewIn"];
                "multipart/form-data": components["schemas"]["PreviewIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PreviewOut"];
                };
            };
        };
    };
    settings_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopSettings"];
                };
            };
        };
    };
    settings_update: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedShopSettings"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedShopSettings"];
                "multipart/form-data": components["schemas"]["PatchedShopSettings"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopSettings"];
                };
            };
        };
    };
    settings_modules_update: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedModulesRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedModulesRequest"];
                "multipart/form-data": components["schemas"]["PatchedModulesRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Modules"];
                };
            };
        };
    };
    shifts_list: {
        parameters: {
            query?: {
                branch_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Opened on or after, shop time */
                date_from?: string;
                /** @description Opened on or before, shop time */
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                register_id?: string;
                /**
                 * @description * `open` - Open
                 *     * `closed` - Closed
                 */
                status?: "open" | "closed";
                user_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShiftOutCursorPage"];
                };
            };
        };
    };
    shifts_open: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ShiftOpenRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["ShiftOpenRequest"];
                "multipart/form-data": components["schemas"]["ShiftOpenRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShiftOut"];
                };
            };
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShiftOut"];
                };
            };
        };
    };
    shifts_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shift_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShiftOut"];
                };
            };
        };
    };
    shifts_cash_moves: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shift_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CashMoveOut"][];
                };
            };
        };
    };
    shifts_cash_move: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shift_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CashMoveRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["CashMoveRequest"];
                "multipart/form-data": components["schemas"]["CashMoveRequest"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CashMoveOut"];
                };
            };
        };
    };
    shifts_close: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shift_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ShiftCloseRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["ShiftCloseRequest"];
                "multipart/form-data": components["schemas"]["ShiftCloseRequest"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShiftCloseOut"];
                };
            };
        };
    };
    shifts_summary: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shift_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShiftSummaryOut"];
                };
            };
        };
    };
    shifts_z_report: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                shift_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ZReportOut"];
                };
            };
        };
    };
    shifts_current: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CurrentShiftOut"];
                };
            };
        };
    };
    shop_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopOut"];
                };
            };
        };
    };
    shop_update: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedShopUpdate"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedShopUpdate"];
                "multipart/form-data": components["schemas"]["PatchedShopUpdate"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShopOut"];
                };
            };
        };
    };
    shop_accept_terms: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TermsRequest"];
                "application/x-www-form-urlencoded": components["schemas"]["TermsRequest"];
                "multipart/form-data": components["schemas"]["TermsRequest"];
            };
        };
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    stock_batches: {
        parameters: {
            query?: {
                /** @description Default: the session's branch */
                branch_id?: string;
                expired?: boolean | null;
                expiring_within_days?: number;
                variant_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchOut"][];
                };
            };
        };
    };
    stock_levels: {
        parameters: {
            query?: {
                /** @description Default: the session's branch */
                branch_id?: string;
                category_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                expiring_within_days?: number;
                include_zero?: boolean;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                low_stock?: boolean;
                product_id?: string;
                q?: string;
                variant_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LevelOutCursorPage"];
                };
            };
        };
    };
    stock_lookup: {
        parameters: {
            query: {
                variant_id: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StockLookupOut"];
                };
            };
        };
    };
    stock_movements: {
        parameters: {
            query?: {
                branch_id?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                date_from?: string;
                /** @description Inclusive */
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                movement_type?: string;
                variant_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MovementOutCursorPage"];
                };
            };
        };
    };
    stock_opening: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OpeningIn"];
                "application/x-www-form-urlencoded": components["schemas"]["OpeningIn"];
                "multipart/form-data": components["schemas"]["OpeningIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OpeningOut"];
                };
            };
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OpeningOut"];
                };
            };
        };
    };
    suppliers_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                has_payable?: boolean | null;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                q?: string;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupplierOutCursorPage"];
                };
            };
        };
    };
    suppliers_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SupplierIn"];
                "application/x-www-form-urlencoded": components["schemas"]["SupplierIn"];
                "multipart/form-data": components["schemas"]["SupplierIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupplierOut"];
                };
            };
        };
    };
    suppliers_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                supplier_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupplierOut"];
                };
            };
        };
    };
    suppliers_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                supplier_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedSupplierPatch"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedSupplierPatch"];
                "multipart/form-data": components["schemas"]["PatchedSupplierPatch"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupplierOut"];
                };
            };
        };
    };
    suppliers_ledger: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                date_from?: string;
                date_to?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
            };
            header?: never;
            path: {
                supplier_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupplierLedgerOutCursorPage"];
                };
            };
        };
    };
    supplier_payments_list: {
        parameters: {
            query?: {
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
            };
            header?: never;
            path: {
                supplier_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupplierPaymentOutCursorPage"];
                };
            };
        };
    };
    supplier_payments_create: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                supplier_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SupplierPaymentIn"];
                "application/x-www-form-urlencoded": components["schemas"]["SupplierPaymentIn"];
                "multipart/form-data": components["schemas"]["SupplierPaymentIn"];
            };
        };
        responses: {
            /** @description Repeated client_request_id */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupplierPaymentCreatedOut"];
                };
            };
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SupplierPaymentCreatedOut"];
                };
            };
        };
    };
    tax_rates_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
                /**
                 * @description * `standard` - Standard
                 *     * `reduced` - Reduced
                 *     * `zero` - Zero-rated
                 *     * `exempt` - Exempt
                 */
                tax_type?: "standard" | "reduced" | "zero" | "exempt";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TaxRateOutPage"];
                };
            };
        };
    };
    tax_rates_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TaxRateIn"];
                "application/x-www-form-urlencoded": components["schemas"]["TaxRateIn"];
                "multipart/form-data": components["schemas"]["TaxRateIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TaxRateOut"];
                };
            };
        };
    };
    tax_rates_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    tax_rates_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedTaxRateIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedTaxRateIn"];
                "multipart/form-data": components["schemas"]["PatchedTaxRateIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TaxRateOut"];
                };
            };
        };
    };
    units_list: {
        parameters: {
            query?: {
                /** @description Page number, from 1 */
                page?: number;
                /** @description Rows per page (default 50, at most 200) */
                page_size?: number;
                q?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnitOutPage"];
                };
            };
        };
    };
    units_create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UnitIn"];
                "application/x-www-form-urlencoded": components["schemas"]["UnitIn"];
                "multipart/form-data": components["schemas"]["UnitIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnitOut"];
                };
            };
        };
    };
    units_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description No response body */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    units_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                obj_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedUnitIn"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedUnitIn"];
                "multipart/form-data": components["schemas"]["PatchedUnitIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnitOut"];
                };
            };
        };
    };
    variants_list: {
        parameters: {
            query?: {
                barcode?: string;
                /** @description The `next` value of the previous page */
                cursor?: string;
                /** @description Rows per page (default 50, at most 200) */
                limit?: number;
                product_id?: string;
                q?: string;
                /**
                 * @description * `active` - Active
                 *     * `inactive` - Inactive
                 */
                status?: "active" | "inactive";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VariantOutCursorPage"];
                };
            };
        };
    };
    variants_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                variant_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VariantOut"];
                };
            };
        };
    };
    variants_update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                variant_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PatchedVariantUpdate"];
                "application/x-www-form-urlencoded": components["schemas"]["PatchedVariantUpdate"];
                "multipart/form-data": components["schemas"]["PatchedVariantUpdate"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VariantOut"];
                };
            };
        };
    };
    variants_barcodes_add: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                variant_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BarcodeIn"];
                "application/x-www-form-urlencoded": components["schemas"]["BarcodeIn"];
                "multipart/form-data": components["schemas"]["BarcodeIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BarcodeOut"];
                };
            };
        };
    };
    barcodes_generate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                variant_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GeneratedBarcodeOut"];
                };
            };
        };
    };
    variants_combo_items_put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                variant_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ComboItemsIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ComboItemsIn"];
                "multipart/form-data": components["schemas"]["ComboItemsIn"];
            };
        };
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ComboItemsOut"];
                };
            };
        };
    };
    variants_conversions_add: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                variant_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ConversionIn"];
                "application/x-www-form-urlencoded": components["schemas"]["ConversionIn"];
                "multipart/form-data": components["schemas"]["ConversionIn"];
            };
        };
        responses: {
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConversionOut"];
                };
            };
        };
    };
    variants_lookup: {
        parameters: {
            query?: {
                barcode?: string;
                /** @description Prices use this customer's group (customer group price first) */
                customer_id?: string;
                limit?: number;
                q?: string;
                variant_id?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LookupOut"][];
                };
            };
        };
    };
}
