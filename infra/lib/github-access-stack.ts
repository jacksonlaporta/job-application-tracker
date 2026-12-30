import * as cdk from "aws-cdk-lib";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as iam from "aws-cdk-lib/aws-iam";
import { Construct } from "constructs";

export interface GitHubAccessStackProps extends cdk.StackProps {
  readonly gitHubRepository: string;
  readonly gitHubOwnerId: number;
  readonly gitHubRepositoryId: number;
  readonly gitHubEnvironment: string;
  readonly imageRepositories: ecr.IRepository[];
}

const clusterName = "tracker";
const serviceNames = ["tracker", "tracker-import-worker"];
const migrationTaskFamily = "tracker-migrate";
const migrationStackName = "JobTrackerMigration";
const logGroupNames = ["/tracker/migrate", "/tracker/app"];
const bootstrapRoles = ["deploy", "file-publishing", "lookup"];

export class GitHubAccessStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: GitHubAccessStackProps) {
    super(scope, id, props);

    const provider = new iam.OidcProviderNative(this, "GitHubProvider", {
      url: "https://token.actions.githubusercontent.com",
      clientIds: ["sts.amazonaws.com"],
    });
    const [owner, repository] = props.gitHubRepository.split("/");
    const role = new iam.Role(this, "DeployRole", {
      description: `Releases the app from the ${props.gitHubEnvironment} environment of ${props.gitHubRepository}`,
      assumedBy: new iam.WebIdentityPrincipal(provider.oidcProviderArn, {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": `repo:${owner}@${props.gitHubOwnerId}/${repository}@${props.gitHubRepositoryId}:environment:${props.gitHubEnvironment}`,
        },
      }),
      maxSessionDuration: cdk.Duration.hours(1),
    });
    const qualifier = cdk.DefaultStackSynthesizer.DEFAULT_QUALIFIER;

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["sts:AssumeRole", "sts:TagSession"],
        resources: bootstrapRoles.map((name) =>
          this.formatArn({
            service: "iam",
            region: "",
            resource: "role",
            resourceName: `cdk-${qualifier}-${name}-role-${this.account}-${this.region}`,
          }),
        ),
      }),
    );

    for (const repository of props.imageRepositories) {
      repository.grantPullPush(role);
      repository.grantRead(role);
    }

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["cloudformation:DescribeStacks"],
        resources: [
          this.formatArn({
            service: "cloudformation",
            resource: "stack",
            resourceName: `${migrationStackName}/*`,
          }),
        ],
      }),
    );

    const clusterArn = this.formatArn({
      service: "ecs",
      resource: "cluster",
      resourceName: clusterName,
    });

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["ecs:RunTask"],
        resources: [
          this.formatArn({
            service: "ecs",
            resource: "task-definition",
            resourceName: `${migrationTaskFamily}:*`,
          }),
        ],
        conditions: { ArnEquals: { "ecs:cluster": clusterArn } },
      }),
    );

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["iam:PassRole"],
        resources: [
          this.formatArn({
            service: "iam",
            region: "",
            resource: "role",
            resourceName: `${migrationStackName}-*`,
          }),
        ],
        conditions: {
          StringEquals: { "iam:PassedToService": "ecs-tasks.amazonaws.com" },
        },
      }),
    );

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["ecs:DescribeTasks"],
        resources: [
          this.formatArn({
            service: "ecs",
            resource: "task",
            resourceName: `${clusterName}/*`,
          }),
        ],
      }),
    );

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["ecs:ListTasks"],
        resources: ["*"],
        conditions: { ArnEquals: { "ecs:cluster": clusterArn } },
      }),
    );

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["ecs:DescribeServices"],
        resources: serviceNames.map((name) =>
          this.formatArn({
            service: "ecs",
            resource: "service",
            resourceName: `${clusterName}/${name}`,
          }),
        ),
      }),
    );

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["ecs:DescribeTaskDefinition"],
        resources: ["*"],
      }),
    );

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["logs:FilterLogEvents", "logs:GetLogEvents"],
        resources: logGroupNames.map((name) =>
          this.formatArn({
            service: "logs",
            resource: "log-group",
            resourceName: `${name}:*`,
            arnFormat: cdk.ArnFormat.COLON_RESOURCE_NAME,
          }),
        ),
      }),
    );

    new cdk.CfnOutput(this, "RoleArn", { value: role.roleArn });
  }
}
