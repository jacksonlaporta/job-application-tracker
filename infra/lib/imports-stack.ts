import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3n from "aws-cdk-lib/aws-s3-notifications";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";

export interface ImportsStackProps extends cdk.StackProps {
  readonly appUrl: string;
}

export class ImportsStack extends cdk.Stack {
  public readonly bucket: s3.IBucket;
  public readonly queue: sqs.IQueue;

  constructor(scope: Construct, id: string, props: ImportsStackProps) {
    super(scope, id, props);

    const deadLetterQueue = new sqs.Queue(this, "DeadLetterQueue", {
      queueName: "tracker-imports-dead-letter",
      retentionPeriod: cdk.Duration.days(7),
    });

    const queue = new sqs.Queue(this, "Queue", {
      queueName: "tracker-imports",
      retentionPeriod: cdk.Duration.days(4),
      visibilityTimeout: cdk.Duration.minutes(1),
      deadLetterQueue: { queue: deadLetterQueue, maxReceiveCount: 5 },
    });
    this.queue = queue;

    const bucket = new s3.Bucket(this, "Bucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      lifecycleRules: [
        {
          id: "expire-uploaded-files",
          expiration: cdk.Duration.days(7),
        },
      ],
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.POST],
          allowedOrigins: [props.appUrl],
        },
      ],
    });
    this.bucket = bucket;

    bucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.SqsDestination(queue),
    );

    new cdk.CfnOutput(this, "BucketName", { value: bucket.bucketName });
  }
}
