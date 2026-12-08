import * as ecs from "aws-cdk-lib/aws-ecs";
import * as rds from "aws-cdk-lib/aws-rds";

export function databaseSecrets(
  database: rds.DatabaseInstance,
): Record<string, ecs.Secret> {
  const secret = database.secret;

  if (!secret) {
    throw new Error("The database has no secret in Secrets Manager.");
  }

  return {
    DATABASE_HOST: ecs.Secret.fromSecretsManager(secret, "host"),
    DATABASE_PORT: ecs.Secret.fromSecretsManager(secret, "port"),
    DATABASE_USER: ecs.Secret.fromSecretsManager(secret, "username"),
    DATABASE_PASSWORD: ecs.Secret.fromSecretsManager(secret, "password"),
    DATABASE_NAME: ecs.Secret.fromSecretsManager(secret, "dbname"),
  };
}
