import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as logs from "aws-cdk-lib/aws-logs";
import * as rds from "aws-cdk-lib/aws-rds";
import { Construct } from "constructs";
import { databaseSecrets } from "./database-secrets";

export interface MigrationStackProps extends cdk.StackProps {
  readonly vpc: ec2.IVpc;
  readonly database: rds.DatabaseInstance;
  readonly repository: ecr.IRepository;
}

export class MigrationStack extends cdk.Stack {
  readonly cluster: ecs.Cluster;

  constructor(scope: Construct, id: string, props: MigrationStackProps) {
    super(scope, id, props);

    const imageTag = new cdk.CfnParameter(this, "ImageTag", {
      description: "The Git commit that the image was built from",
      allowedPattern: "[0-9a-f]{7,40}",
      constraintDescription: "must be the hash of a Git commit",
    });

    this.cluster = new ecs.Cluster(this, "Cluster", {
      clusterName: "tracker",
      vpc: props.vpc,
    });

    const logGroup = new logs.LogGroup(this, "LogGroup", {
      logGroupName: "/tracker/migrate",
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const taskDefinition = new ecs.FargateTaskDefinition(
      this,
      "TaskDefinition",
      {
        family: "tracker-migrate",
        cpu: 256,
        memoryLimitMiB: 512,
        runtimePlatform: {
          cpuArchitecture: ecs.CpuArchitecture.ARM64,
          operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
        },
      },
    );

    taskDefinition.addContainer("migrate", {
      image: ecs.ContainerImage.fromEcrRepository(
        props.repository,
        imageTag.valueAsString,
      ),
      secrets: databaseSecrets(props.database),
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: "migrate", logGroup }),
    });

    const securityGroup = new ec2.SecurityGroup(this, "SecurityGroup", {
      vpc: props.vpc,
      description: "The migration task",
    });
    securityGroup.connections.allowToDefaultPort(props.database);

    const subnetIds = props.vpc.publicSubnets
      .map((subnet) => subnet.subnetId)
      .join(",");

    new cdk.CfnOutput(this, "NetworkConfiguration", {
      value: `awsvpcConfiguration={subnets=[${subnetIds}],securityGroups=[${securityGroup.securityGroupId}],assignPublicIp=ENABLED}`,
    });
  }
}
