import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as rds from "aws-cdk-lib/aws-rds";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";
import { databaseSecrets } from "./database-secrets";

export interface ServiceStackProps extends cdk.StackProps {
  readonly appUrl: string;
  readonly vpc: ec2.IVpc;
  readonly cluster: ecs.ICluster;
  readonly database: rds.DatabaseInstance;
  readonly repository: ecr.IRepository;
  readonly certificate: acm.ICertificate;
  readonly cognitoIssuer: string;
  readonly cognitoDomain: string;
  readonly cognitoClientId: string;
  readonly importsBucket: s3.IBucket;
  readonly importsQueue: sqs.IQueue;
}

export class ServiceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: ServiceStackProps) {
    super(scope, id, props);

    const imageTag = new cdk.CfnParameter(this, "ImageTag", {
      description: "The Git commit that the image was built from",
      allowedPattern: "[0-9a-f]{7,40}",
      constraintDescription: "must be the hash of a Git commit",
    });

    const cognitoClientSecret = secretsmanager.Secret.fromSecretNameV2(
      this,
      "CognitoClientSecret",
      "job-tracker/cognito",
    );

    const logGroup = new logs.LogGroup(this, "LogGroup", {
      logGroupName: "/tracker/app",
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const image = ecs.ContainerImage.fromEcrRepository(
      props.repository,
      imageTag.valueAsString,
    );

    const taskSize = {
      cpu: 256,
      memoryLimitMiB: 512,
      runtimePlatform: {
        cpuArchitecture: ecs.CpuArchitecture.ARM64,
        operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
      },
    };

    const taskDefinition = new ecs.FargateTaskDefinition(
      this,
      "TaskDefinition",
      { family: "tracker", ...taskSize },
    );

    taskDefinition.addContainer("app", {
      image,
      portMappings: [{ containerPort: 3000 }],
      environment: {
        HOSTNAME: "0.0.0.0",
        APP_URL: props.appUrl,
        COGNITO_ISSUER: props.cognitoIssuer,
        COGNITO_DOMAIN: props.cognitoDomain,
        COGNITO_CLIENT_ID: props.cognitoClientId,
        IMPORTS_BUCKET: props.importsBucket.bucketName,
      },
      secrets: {
        ...databaseSecrets(props.database),
        COGNITO_CLIENT_SECRET:
          ecs.Secret.fromSecretsManager(cognitoClientSecret),
      },
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: "app", logGroup }),
    });

    taskDefinition.addToTaskRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:PutObject"],
        resources: [props.importsBucket.arnForObjects("*")],
      }),
    );

    const service = new ecs.FargateService(this, "Service", {
      serviceName: "tracker",
      cluster: props.cluster,
      taskDefinition,
      desiredCount: 1,
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      circuitBreaker: { enable: true, rollback: true },
      healthCheckGracePeriod: cdk.Duration.seconds(60),
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      assignPublicIp: true,
    });
    service.connections.allowToDefaultPort(props.database);

    const loadBalancer = new elbv2.ApplicationLoadBalancer(
      this,
      "LoadBalancer",
      { vpc: props.vpc, internetFacing: true },
    );

    const listener = loadBalancer.addListener("Https", {
      port: 443,
      certificates: [props.certificate],
    });

    loadBalancer.addRedirect();

    listener.addTargets("App", {
      port: 3000,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [service],
      deregistrationDelay: cdk.Duration.seconds(30),
      healthCheck: {
        path: "/health",
        interval: cdk.Duration.seconds(10),
        timeout: cdk.Duration.seconds(5),
        healthyThresholdCount: 2,
        unhealthyThresholdCount: 3,
      },
    });

    new cdk.CfnOutput(this, "LoadBalancerDnsName", {
      value: loadBalancer.loadBalancerDnsName,
    });

    const workerTaskDefinition = new ecs.FargateTaskDefinition(
      this,
      "WorkerTaskDefinition",
      { family: "tracker-import-worker", ...taskSize },
    );

    workerTaskDefinition.addContainer("import-worker", {
      image,
      command: ["node", "build/import-worker.mjs"],
      environment: { IMPORTS_QUEUE_URL: props.importsQueue.queueUrl },
      secrets: databaseSecrets(props.database),
      healthCheck: {
        command: [
          "CMD-SHELL",
          'test -n "$(find /tmp/import-worker-heartbeat -mmin -2)"',
        ],
        interval: cdk.Duration.seconds(30),
        timeout: cdk.Duration.seconds(5),
        retries: 3,
      },
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: "worker", logGroup }),
    });

    workerTaskDefinition.addToTaskRolePolicy(
      new iam.PolicyStatement({
        actions: ["sqs:ReceiveMessage", "sqs:DeleteMessage"],
        resources: [props.importsQueue.queueArn],
      }),
    );
    workerTaskDefinition.addToTaskRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:GetObject"],
        resources: [props.importsBucket.arnForObjects("*")],
      }),
    );
    workerTaskDefinition.addToTaskRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:ListBucket"],
        resources: [props.importsBucket.bucketArn],
      }),
    );

    const workerService = new ecs.FargateService(this, "WorkerService", {
      serviceName: "tracker-import-worker",
      cluster: props.cluster,
      taskDefinition: workerTaskDefinition,
      desiredCount: 1,
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      circuitBreaker: { enable: true, rollback: false },
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      assignPublicIp: true,
    });
    workerService.connections.allowToDefaultPort(props.database);
  }
}
