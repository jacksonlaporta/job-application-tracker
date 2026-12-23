export const FAKE_AWS_ENVIRONMENT = {
  IMPORTS_BUCKET: "e2e-imports-bucket",
  AWS_REGION: "eu-west-2",
  AWS_ACCESS_KEY_ID: "e2e-access-key-id",
  AWS_SECRET_ACCESS_KEY: "e2e-secret-access-key",
  AWS_SESSION_TOKEN: "",
  AWS_PROFILE: "",
};

export const BUCKET_ADDRESS = `https://${FAKE_AWS_ENVIRONMENT.IMPORTS_BUCKET}.s3.${FAKE_AWS_ENVIRONMENT.AWS_REGION}.amazonaws.com/`;
