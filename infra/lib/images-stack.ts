import * as cdk from "aws-cdk-lib";
import * as ecr from "aws-cdk-lib/aws-ecr";
import { Construct } from "constructs";

export class ImagesStack extends cdk.Stack {
  readonly appRepository: ecr.Repository;
  readonly migrateRepository: ecr.Repository;

  constructor(scope: Construct, id: string, props: cdk.StackProps) {
    super(scope, id, props);

    this.appRepository = new ecr.Repository(this, "AppRepository", {
      repositoryName: "tracker",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      emptyOnDelete: true,
    });

    this.migrateRepository = new ecr.Repository(this, "MigrateRepository", {
      repositoryName: "tracker-migrate",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      emptyOnDelete: true,
    });

    new cdk.CfnOutput(this, "AppRepositoryUri", {
      value: this.appRepository.repositoryUri,
    });
    new cdk.CfnOutput(this, "MigrateRepositoryUri", {
      value: this.migrateRepository.repositoryUri,
    });
  }
}
