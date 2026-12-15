import { Stack, StackProps, RemovalPolicy, Duration } from "aws-cdk-lib";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as lambdaNodeJS from "aws-cdk-lib/aws-lambda-nodejs"
import * as logs from "aws-cdk-lib/aws-logs"
import * as cognito from "aws-cdk-lib/aws-cognito"
import * as iam from 'aws-cdk-lib/aws-iam'
import { Construct } from "constructs";

export interface MobileApiGatewayProps extends StackProps {
    userPhoneInfoHandler: lambdaNodeJS.NodejsFunction
    userRegistrationHandler: lambdaNodeJS.NodejsFunction
    rideSharingHandler: lambdaNodeJS.NodejsFunction

    preSignUpHandler: lambdaNodeJS.NodejsFunction
    verifyAuthChallengeResponseHandler: lambdaNodeJS.NodejsFunction
    createAuthChallengeHandler: lambdaNodeJS.NodejsFunction
    defineAuthChallengeHandler: lambdaNodeJS.NodejsFunction
    preAuthenticationHandler: lambdaNodeJS.NodejsFunction
    preTokenGenerationHandler: lambdaNodeJS.NodejsFunction
    postConfirmationHandler: lambdaNodeJS.NodejsFunction
}

export class MobileApiGatewayStack extends Stack {
    readonly mobileApiGateway: apigateway.RestApi

    private static readonly MOBILE_API_GW_LOG_GROUP_NAME = '/aws/api/MobileApiGW';
    private static readonly MOBILE_API_GATEWAY_NAME = 'MobileApiGW';
    private static readonly MOBILE_USER_POOL_NAME = 'MobilePool';
    private static readonly DOMAIN_PREFIX = 'mobile-xgmobile';
    private static readonly MOBILE_CLIENT_NAME = 'MobileClient';

    private static readonly MOBILE_USER_AUTHORIZER_NAME = 'UserAuthorizer';

    private static readonly MOBILE_USER_PHONES_INFO_RESOURCE = 'userphonesinfo';
    private static readonly MOBILE_USER_REGISTRATION_RESOURCE = 'userregistration';
    private static readonly MOBILE_RIDE_SHARING_RESOURCE = 'ridesharing';

    private userAuthorizer: apigateway.CognitoUserPoolsAuthorizer

    constructor(scope: Construct, id: string, props: MobileApiGatewayProps) {
        super(scope, id, props);

        this.mobileApiGateway = this.createMobileApiGateway({
            props: props
        });

        const mobilePool = this.createCognitoAuth({
            props: props
        });

        const adminUserPolicyStatement = new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ["cognito-idp:AdminGetUser"],
            resources: [mobilePool.userPoolArn]
        })
        const adminUserPolicy = new iam.Policy(this, 'AdminGetUserPolicy', {
            statements: [adminUserPolicyStatement]
        })
        adminUserPolicy.attachToRole(<iam.Role>props.userRegistrationHandler.role)

        this.createUserPhoneInfoResource({
            props: props,
            api: this.mobileApiGateway
        })

        this.createUserRegistrationResource({
            props: props,
            api: this.mobileApiGateway
        })

        this.createRideSharingResource({
            props: props,
            api: this.mobileApiGateway
        })
    }

    private createMobileApiGateway(options: {
        props: MobileApiGatewayProps
    }): apigateway.RestApi {
        const logGroup = new logs.LogGroup(this, MobileApiGatewayStack.MOBILE_API_GW_LOG_GROUP_NAME, {
            logGroupName: MobileApiGatewayStack.MOBILE_API_GW_LOG_GROUP_NAME,
            retention: logs.RetentionDays.ONE_MONTH,
            removalPolicy: RemovalPolicy.DESTROY
        });
        const mobileApiGateway = new apigateway.RestApi(this, MobileApiGatewayStack.MOBILE_API_GATEWAY_NAME, {
            restApiName: MobileApiGatewayStack.MOBILE_API_GATEWAY_NAME,
            description: MobileApiGatewayStack.MOBILE_API_GATEWAY_NAME,
            cloudWatchRole: true,
            deployOptions: {
                stageName: 'dev',
                throttlingRateLimit: 500,
                throttlingBurstLimit: 500,
                accessLogDestination: new apigateway.LogGroupLogDestination(logGroup),
                accessLogFormat: apigateway.AccessLogFormat.jsonWithStandardFields({
                    httpMethod: true,
                    caller: false,
                    ip: true,
                    protocol: true,
                    requestTime: true,
                    resourcePath: true,
                    responseLength: true,
                    status: true,
                    user: true
                })
            }
        });

        return mobileApiGateway;
    }

    private createCognitoAuth(options: {
        props: MobileApiGatewayProps
    }): cognito.UserPool {
        const mobilePool = new cognito.UserPool(this, MobileApiGatewayStack.MOBILE_USER_POOL_NAME, {
            lambdaTriggers: {
                preSignUp: options.props.preSignUpHandler,
                postConfirmation: options.props.postConfirmationHandler,
                verifyAuthChallengeResponse: options.props.verifyAuthChallengeResponseHandler,
                createAuthChallenge: options.props.createAuthChallengeHandler,
                defineAuthChallenge: options.props.defineAuthChallengeHandler,
                preAuthentication: options.props.preAuthenticationHandler,
            },
            userPoolName: MobileApiGatewayStack.MOBILE_USER_POOL_NAME,
            removalPolicy: RemovalPolicy.DESTROY,
            selfSignUpEnabled: true,
            autoVerify: {
                phone: false
            },
            signInAliases: {
                phone: true
            },
        })

        mobilePool.addTrigger(cognito.UserPoolOperation.PRE_TOKEN_GENERATION_CONFIG, options.props.preTokenGenerationHandler, cognito.LambdaVersion.V2_0);

        mobilePool.addDomain('MobileDomainV2', {
            cognitoDomain: {
                domainPrefix: `${MobileApiGatewayStack.DOMAIN_PREFIX}`
            }
        })

        const mobileAppCient = mobilePool.addClient('mobile-client', {
            userPoolClientName: MobileApiGatewayStack.MOBILE_CLIENT_NAME,
            authFlows: {
                userPassword: true,
                custom: true,
                adminUserPassword: true
            },
            generateSecret: false,
            accessTokenValidity: Duration.hours(1),
            idTokenValidity: Duration.hours(1),
            refreshTokenValidity: Duration.days(30),
            writeAttributes: new cognito.ClientAttributes()
                .withCustomAttributes()
                .withStandardAttributes({
                    phoneNumber: false,
                    phoneNumberVerified: false
                })
        })

        this.userAuthorizer = new apigateway.CognitoUserPoolsAuthorizer(this, MobileApiGatewayStack.MOBILE_USER_AUTHORIZER_NAME, {
            authorizerName: MobileApiGatewayStack.MOBILE_USER_AUTHORIZER_NAME,
            cognitoUserPools: [mobilePool]
        })

        return mobilePool
    }

    private createUserPhoneInfoResource(options: {
        props: MobileApiGatewayProps,
        api: apigateway.RestApi
    }) {
        const lambdaIntegration = new apigateway.LambdaIntegration(options.props.userPhoneInfoHandler);

        const userPhonesInfoResource = options.api.root.addResource(MobileApiGatewayStack.MOBILE_USER_PHONES_INFO_RESOURCE);

        userPhonesInfoResource.addMethod('GET', lambdaIntegration, {
            authorizer: this.userAuthorizer,
            authorizationType: apigateway.AuthorizationType.COGNITO,
            authorizationScopes: ['read']
        });
    }

    private createUserRegistrationResource(options: {
        props: MobileApiGatewayProps,
        api: apigateway.RestApi
    }) {
        const lambdaIntegration = new apigateway.LambdaIntegration(options.props.userRegistrationHandler);

        const userRegistrationResource = options.api.root.addResource(MobileApiGatewayStack.MOBILE_USER_REGISTRATION_RESOURCE);

        userRegistrationResource.addMethod('POST', lambdaIntegration, {
            authorizer: this.userAuthorizer,
            authorizationType: apigateway.AuthorizationType.COGNITO,
            authorizationScopes: ['write'],
        });

        userRegistrationResource.addMethod('GET', lambdaIntegration, {
            authorizer: this.userAuthorizer,
            authorizationType: apigateway.AuthorizationType.COGNITO,
            authorizationScopes: ['read'],
        });
    }

    private createRideSharingResource(options: {
        props: MobileApiGatewayProps,
        api: apigateway.RestApi
    }) {
        const lambdaIntegration = new apigateway.LambdaIntegration(options.props.rideSharingHandler);

        const rideSharingResource = options.api.root.addResource(MobileApiGatewayStack.MOBILE_RIDE_SHARING_RESOURCE);

        rideSharingResource.addMethod('POST', lambdaIntegration, {
            authorizer: this.userAuthorizer,
            authorizationType: apigateway.AuthorizationType.COGNITO,
            authorizationScopes: ['write'],
        });

        rideSharingResource.addMethod('GET', lambdaIntegration, {
            authorizer: this.userAuthorizer,
            authorizationType: apigateway.AuthorizationType.COGNITO,
            authorizationScopes: ['read'],
        });
    }
}