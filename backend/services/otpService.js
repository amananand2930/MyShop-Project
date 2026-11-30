const MSG91_BASE_URL = "https://control.msg91.com/api/v5/otp";

const getOtpConfig = () => {
  if (process.env.MSG91_OTP_ENABLED !== "true") {
    const error = new Error("OTP_CONFIGURATION_MISSING");
    error.code = "OTP_CONFIGURATION_MISSING";
    throw error;
  }
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env.MSG91_OTP_TEMPLATE_ID;
  if (!authKey || !templateId) {
    const error = new Error("OTP_CONFIGURATION_MISSING");
    error.code = "OTP_CONFIGURATION_MISSING";
    throw error;
  }
  return { authKey, templateId };
};

const requestMsg91 = async (url, method = "GET") => {
  const { authKey } = getOtpConfig();
  const response = await fetch(url, {
    method,
    headers: { authkey: authKey, Accept: "application/json", "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.type !== "success") {
    const error = new Error("OTP_PROVIDER_REQUEST_FAILED");
    error.code = "OTP_PROVIDER_REQUEST_FAILED";
    error.statusCode = response.status;
    throw error;
  }
  return data;
};

const sendOtp = async (phone) => {
  const { templateId } = getOtpConfig();
  const url = new URL(MSG91_BASE_URL);
  url.searchParams.set("template_id", templateId);
  url.searchParams.set("mobile", phone);
  url.searchParams.set("otp_length", "6");
  url.searchParams.set("otp_expiry", "5");
  url.searchParams.set("unicode", "0");
  const result = await requestMsg91(url, "POST");
  if (typeof result.request_id !== "string" || !result.request_id) {
    const error = new Error("OTP_PROVIDER_RESPONSE_INVALID");
    error.code = "OTP_PROVIDER_RESPONSE_INVALID";
    throw error;
  }
  return result.request_id;
};

const verifyOtp = async (phone, otp) => {
  const url = new URL(`${MSG91_BASE_URL}/verify`);
  url.searchParams.set("mobile", phone);
  url.searchParams.set("otp", otp);
  await requestMsg91(url);
};

module.exports = { sendOtp, verifyOtp };
