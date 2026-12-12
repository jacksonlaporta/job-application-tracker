import * as cdk from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import { Construct } from "constructs";
import { loginStyle } from "./login-style";

export interface AuthStackProps extends cdk.StackProps {
  readonly domainPrefix: string;
  readonly appUrls: string[];
}

export class AuthStack extends cdk.Stack {
  readonly issuer: string;
  readonly managedLoginUrl: string;
  readonly clientId: string;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    const userPool = new cognito.UserPool(this, "UserPool", {
      userPoolName: "job-tracker",
      featurePlan: cognito.FeaturePlan.ESSENTIALS,
      signInAliases: { email: true },
      signInCaseSensitive: false,
      selfSignUpEnabled: true,
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: true },
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      deletionProtection: false,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const appClient = userPool.addClient("WebAppClient", {
      userPoolClientName: "job-tracker-web",
      generateSecret: true,
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL],
        callbackUrls: props.appUrls.map((url) => `${url}/auth/callback`),
        logoutUrls: props.appUrls.map((url) => `${url}/`),
      },
      supportedIdentityProviders: [
        cognito.UserPoolClientIdentityProvider.COGNITO,
      ],
      preventUserExistenceErrors: true,
      idTokenValidity: cdk.Duration.minutes(60),
      accessTokenValidity: cdk.Duration.minutes(60),
      refreshTokenValidity: cdk.Duration.days(30),
      enableTokenRevocation: true,
    });

    const domain = userPool.addDomain("ManagedLoginDomain", {
      cognitoDomain: { domainPrefix: props.domainPrefix },
      managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    });

    const style = new cognito.CfnManagedLoginBranding(
      this,
      "ManagedLoginStyle",
      {
        userPoolId: userPool.userPoolId,
        clientId: appClient.userPoolClientId,
        settings: loginStyle,
      },
    );
    style.node.addDependency(domain);

    this.issuer = `https://cognito-idp.${this.region}.amazonaws.com/${userPool.userPoolId}`;
    this.managedLoginUrl = domain.baseUrl();
    this.clientId = appClient.userPoolClientId;

    new cdk.CfnOutput(this, "Issuer", { value: this.issuer });
    new cdk.CfnOutput(this, "ManagedLoginUrl", { value: this.managedLoginUrl });
    new cdk.CfnOutput(this, "UserPoolId", { value: userPool.userPoolId });
    new cdk.CfnOutput(this, "ClientId", { value: this.clientId });
  }
}
