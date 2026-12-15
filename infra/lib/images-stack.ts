import * as cdk from "aws-cdk-lib";
import * as ecr from "aws-cdk-lib/aws-ecr";
import { Construct } from "constructs";

export class ImagesStack extends cdk.Stack {
  readonly appRepository: ecr.Repository;
  readonly migrateRepository: ecr.Repository;

  constructor(scope: Construct, id: string, props: cdk.StackProps) {
    super(scope, id, props);

    const keepRecentImages: ecr.LifecycleRule = {
      description: "Keep the five most recently pushed images",
      tagStatus: ecr.TagStatus.ANY,
      maxImageCount: 5,
    };

    this.appRepository = new ecr.Repository(this, "AppRepository", {
      repositoryName: "tracker",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      emptyOnDelete: true,
      lifecycleRules: [keepRecentImages],
    });

    this.migrateRepository = new ecr.Repository(this, "MigrateRepository", {
      repositoryName: "tracker-migrate",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      emptyOnDelete: true,
      lifecycleRules: [keepRecentImages],
    });

    new cdk.CfnOutput(this, "AppRepositoryUri", {
      value: this.appRepository.repositoryUri,
    });
    new cdk.CfnOutput(this, "MigrateRepositoryUri", {
      value: this.migrateRepository.repositoryUri,
    });
  }
}
