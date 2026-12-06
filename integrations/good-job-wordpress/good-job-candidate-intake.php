<?php
/**
 * Plugin Name: HR AI Candidate Intake
 * Description: Shortcode for an organization's private candidate form.
 * Version: 1.1.1
 */

defined('ABSPATH') || exit;

function gjci_token() {
    $token = get_option('gjci_server_token');
    return is_string($token) && preg_match('/^[0-9a-f]{64}$/D', $token) ? $token : '';
}

register_activation_hook(__FILE__, function () {
    add_option('gjci_server_token', bin2hex(random_bytes(32)), '', false);
});

add_action('admin_menu', function () {
    add_options_page('Good Job Candidate Intake', 'קליטת מועמדים ל-HR AI', 'manage_options', 'gjci', function () {
        if (!current_user_can('manage_options')) return;
        echo '<div class="wrap"><h1>קליטת מועמדים ל-HR AI</h1>';
        if (gjci_token()) {
            echo '<p>טביעת אצבע לחיבור ב-HR AI</p><code dir="ltr">' . esc_html(hash('sha256', gjci_token())) . '</code>';
        } else {
            echo '<p>מפתח החיבור חסר. יש לבטל את הפעלת התוסף ולהפעיל אותו מחדש.</p>';
        }
        echo '</div>';
    });
});

function gjci_form() {
    if (!gjci_token()) return '';
    wp_enqueue_script('gjci-form', plugins_url('form.js', __FILE__), array(), '1.1.1', true);
    ob_start(); ?>
    <section dir="rtl" lang="he">
      <h2>לא מצאת משרה מתאימה?</h2>
      <p>אפשר להשאיר פרטים לצוות <?php echo esc_html(get_bloginfo('name')); ?> כדי שנוכל לפנות אליך בנוגע למשרות מתאימות.</p>
      <form data-good-job-intake action="<?php echo esc_url(admin_url('admin-ajax.php')); ?>" method="post" enctype="multipart/form-data">
        <input type="hidden" name="action" value="gjci_submit">
        <?php wp_nonce_field('gjci_submit', 'gjci_nonce', false); ?>
        <p><label>שם מלא <input name="full_name" autocomplete="name" required maxlength="160"></label></p>
        <p><label>אימייל <input name="email" type="email" autocomplete="email" required maxlength="254"></label></p>
        <p><label>טלפון (אופציונלי) <input name="phone" type="tel" autocomplete="tel" maxlength="40"></label></p>
        <p><label>תחום עבודה מבוקש <input name="desired_work_field" required maxlength="160"></label></p>
        <p><label>אזור עבודה מבוקש <input name="desired_work_region" required maxlength="240"></label></p>
        <p><label>קורות חיים (אופציונלי, עד 3MB) <input name="cv" type="file" accept=".pdf,.docx,.txt"></label></p>
        <p hidden><label>אתר <input name="website" tabindex="-1" autocomplete="off"></label></p>
        <button type="submit">שליחת פרטים</button>
        <p role="status" aria-live="polite"></p>
      </form>
    </section>
    <?php return ob_get_clean();
}
add_shortcode('good_job_candidate_intake', 'gjci_form');

function gjci_submit() {
    $token = gjci_token();
    if (!$token) wp_send_json_error(array('code' => 'unavailable'), 503);
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') wp_send_json_error(array('code' => 'method'), 405);
    $origin = get_http_origin();
    if ($origin && !is_allowed_http_origin($origin)) {
        wp_send_json_error(array('code' => 'unauthorized'), 403);
    }
    if (!check_ajax_referer('gjci_submit', 'gjci_nonce', false)) wp_send_json_error(array('code' => 'expired'), 403);
    if (!empty($_POST['website'])) wp_send_json_success();
    $id = isset($_POST['submission_id']) && is_string($_POST['submission_id']) ? wp_unslash($_POST['submission_id']) : '';
    if (!wp_is_uuid($id, 4)) wp_send_json_error(array('code' => 'invalid_fields'), 400);

    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    $rate_key = 'gjci_' . substr(hash_hmac('sha256', $ip, wp_salt('nonce')), 0, 32);
    $attempts = (int) get_transient($rate_key);
    if ($attempts >= 10) wp_send_json_error(array('code' => 'rate_limited'), 429);
    set_transient($rate_key, $attempts + 1, 10 * MINUTE_IN_SECONDS);

    $boundary = 'goodjob-' . wp_generate_password(40, false, false);
    $body = '';
    foreach (array('full_name', 'email', 'desired_work_field', 'desired_work_region') as $key) {
        $value = isset($_POST[$key]) && is_string($_POST[$key]) ? trim(wp_unslash($_POST[$key])) : '';
        if ($value === '' || strlen($value) > 1024 || preg_match('/[\x00-\x1f\x7f]/', $value)) {
            wp_send_json_error(array('code' => 'invalid_fields'), 400);
        }
        $body .= "--$boundary\r\nContent-Disposition: form-data; name=\"$key\"\r\n\r\n$value\r\n";
    }

    $phone = isset($_POST['phone']) && is_string($_POST['phone']) ? trim(wp_unslash($_POST['phone'])) : '';
    if ($phone !== '') {
        if (strlen($phone) > 40 || !preg_match('/^[+0-9() .-]+$/D', $phone)) {
            wp_send_json_error(array('code' => 'invalid_phone'), 400);
        }
        $body .= "--$boundary\r\nContent-Disposition: form-data; name=\"phone\"\r\n\r\n$phone\r\n";
    }

    $file = $_FILES['cv'] ?? null;
    if ($file && $file['error'] !== UPLOAD_ERR_NO_FILE) {
        if ($file['error'] !== UPLOAD_ERR_OK || $file['size'] > 3 * 1024 * 1024 || !is_uploaded_file($file['tmp_name'])) {
            wp_send_json_error(array('code' => 'invalid_cv'), 413);
        }
        $name = str_replace('"', '', sanitize_file_name($file['name']));
        $contents = file_get_contents($file['tmp_name']);
        if ($name === '' || !$contents) wp_send_json_error(array('code' => 'invalid_cv'), 400);
        $body .= "--$boundary\r\nContent-Disposition: form-data; name=\"cv\"; filename=\"$name\"\r\nContent-Type: application/octet-stream\r\n\r\n$contents\r\n";
    }
    $body .= "--$boundary--\r\n";

    $result = gjci_send($token, $id, $boundary, $body);
    if (is_wp_error($result)) {
        $diagnostic = current_user_can('manage_options') ? sanitize_key($result->get_error_code()) : '';
        wp_send_json_error(array('code' => 'unavailable', 'diagnostic' => $diagnostic), 503);
    }
    $status = (int) wp_remote_retrieve_response_code($result);
    $response = json_decode(wp_remote_retrieve_body($result), true);
    if (in_array($status, array(200, 201), true) && ($response['code'] ?? '') === 'accepted') wp_send_json_success();
    if (in_array($status, array(400, 413, 415), true)) wp_send_json_error(array('code' => $response['code'] ?? 'invalid_fields'), $status);
    $diagnostic = current_user_can('manage_options') ? 'hr-ai-http-' . (int) $status : '';
    wp_send_json_error(array('code' => 'unavailable', 'diagnostic' => $diagnostic), 503);
}
add_action('wp_ajax_gjci_submit', 'gjci_submit');
add_action('wp_ajax_nopriv_gjci_submit', 'gjci_submit');

function gjci_send($token, $id, $boundary, $body) {
    return wp_remote_post('https://www.hr-ai.tech/api/integrations/website/candidates', array(
        'headers' => array('Content-Type' => 'multipart/form-data; boundary=' . $boundary,
            'Authorization' => 'Bearer ' . $token, 'Idempotency-Key' => $id),
        'body' => $body, 'timeout' => 15, 'redirection' => 0,
    ));
}

add_action('elementor_pro/forms/new_record', function ($record) {
    $host = wp_parse_url(home_url(), PHP_URL_HOST);
    $post_id = isset($_POST['post_id']) && is_string($_POST['post_id']) ? wp_unslash($_POST['post_id']) : '';
    $form_id = isset($_POST['form_id']) && is_string($_POST['form_id']) ? wp_unslash($_POST['form_id']) : '';
    if (!in_array($host, array('good-job.co.il', 'www.good-job.co.il'), true)
        || $post_id !== '35' || $form_id !== 'a74a4cc' || !gjci_token()) {
        return;
    }

    $fields = $record->get('fields');
    $name = sanitize_text_field($fields['name']['value'] ?? '');
    $email = sanitize_email($fields['field_b7e4ff4']['value'] ?? '');
    $phone = sanitize_text_field($fields['field_2522475']['value'] ?? '');
    if ($name === '' || !is_email($email)) {
        return;
    }
    $data = array('form_type' => 'contact', 'full_name' => $name, 'email' => $email);
    if ($phone !== '' && strlen($phone) <= 40 && preg_match('/^[+0-9() .-]+$/D', $phone)) {
        $data['phone'] = $phone;
    }

    $boundary = 'goodjob-' . wp_generate_password(40, false, false);
    $body = '';
    foreach ($data as $key => $value) {
        $body .= "--$boundary\r\nContent-Disposition: form-data; name=\"$key\"\r\n\r\n$value\r\n";
    }
    $body .= "--$boundary--\r\n";
    $result = gjci_send(gjci_token(), wp_generate_uuid4(), $boundary, $body);
    if (is_wp_error($result) || !in_array(wp_remote_retrieve_response_code($result), array(200, 201), true)) {
        error_log('Good Job contact form: HR AI intake failed.');
    }
});