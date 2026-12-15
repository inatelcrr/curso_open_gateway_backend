import { Stack, StackProps, RemovalPolicy, Duration } from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda"
import * as lambdaNodeJS from "aws-cdk-lib/aws-lambda-nodejs"
import * as logs from 'aws-cdk-lib/aws-logs';
import * as dynamob from "aws-cdk-lib/aws-dynamodb"
import * as iam from "aws-cdk-lib/aws-iam"
import * as ssm from "aws-cdk-lib/aws-ssm"
import { Construct } from "constructs";

export interface UserPhoneInfoStackProps extends StackProps {
    powerToolsLayer: lambda.ILayerVersion;
    authorizationCodeTransactionDdb: dynamob.TableV2
    authorizationCallbackUrl: string
    openGatewayClientId: ssm.StringParameter
    openGatewayClientSecret: ssm.StringParameter
    openGatewayBaseUrl: ssm.StringParameter
}

export class UserPhoneInfoStack extends Stack {
    readonly userPhoneInfoHandler: lambdaNodeJS.NodejsFunction
    readonly userPhoneInfoDdb: dynamob.TableV2

    readonly userRegistrationHandler: lambdaNodeJS.NodejsFunction
    readonly userRegistrationDdb: dynamob.TableV2

    constructor(scope: Construct, id: string, props: UserPhoneInfoStackProps) {
        super(scope, id, props);

        const userPhoneInfoLayerArn = ssm.StringParameter
            .valueForStringParameter(this, "/lambda/layers/user-phone-info/version-arn")
        const userPhoneInfoLayer = lambda.LayerVersion
            .fromLayerVersionArn(this, "UserPhoneInfoLayerRef", userPhoneInfoLayerArn)

        const openGatewayLayerArn = ssm.StringParameter
            .valueForStringParameter(this, "/lambda/layers/open-gateway/version-arn")
        const openGatewayLayer = lambda.LayerVersion
            .fromLayerVersionArn(this, "OpenGatewayLayerRef", openGatewayLayerArn)

        const authorizationCodeTransactionLayerArn = ssm.StringParameter
            .valueForStringParameter(this, "/lambda/layers/authorization-code/version-arn")
        const authorizationCodeTransactionLayer = lambda.LayerVersion
            .fromLayerVersionArn(this, "AuthorizationCodeTransactionLayerRef", authorizationCodeTransactionLayerArn)

        this.userPhoneInfoDdb = this.createUserPhoneInfoDdb()

        this.userRegistrationDdb = this.createUserRegistrationDdb()

        this.userPhoneInfoHandler = this.createUserPhoneInfoHandler({
            props: props,
            userPhoneInfoDdb: this.userPhoneInfoDdb,
            userRegistrationDdb: this.userRegistrationDdb,
            userPhoneInfoLayer: userPhoneInfoLayer
        })

        this.userRegistrationHandler = this.createUserRegistrationHandler({
            props: props,
            userPhoneInfoDdb: this.userPhoneInfoDdb,
            userRegistrationDdb: this.userRegistrationDdb,
            userPhoneInfoLayer: userPhoneInfoLayer,
            openGatewayLayer: openGatewayLayer,
            authorizationCodeTransactionLayer: authorizationCodeTransactionLayer
        })
    }

    private createUserPhoneInfoHandler(options: {
        props: UserPhoneInfoStackProps,
        userPhoneInfoDdb: dynamob.TableV2,
        userRegistrationDdb: dynamob.TableV2,
        userPhoneInfoLayer: lambda.ILayerVersion
    }): lambdaNodeJS.NodejsFunction {
        const userPhoneInfoHandler = new lambdaNodeJS.NodejsFunction(this, 'UserPhoneInfoHandler', {
            functionName: 'UserPhoneInfoHandler',
            entry: 'lambda/user_registration/userPhoneInfoHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'userphoneinfolayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,
            timeout: Duration.seconds(29),
            environment: {
                USER_PHONE_INFO_TABLE_NAME: options.userPhoneInfoDdb.tableName,
                USER_REGISTRATION_TABLE_NAME: options.userRegistrationDdb.tableName,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'UserPhoneInfoHandlerLogGroup', {
                logGroupName: '/aws/lambda/userPhoneInfoHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            layers: [options.props.powerToolsLayer, options.userPhoneInfoLayer]
        });

        userPhoneInfoHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem'],
            resources: [options.userPhoneInfoDdb.tableArn]
        }));

        return userPhoneInfoHandler
    }

    private createUserRegistrationHandler(options: {
        props: UserPhoneInfoStackProps,
        userPhoneInfoDdb: dynamob.TableV2,
        userRegistrationDdb: dynamob.TableV2,
        userPhoneInfoLayer: lambda.ILayerVersion,
        openGatewayLayer: lambda.ILayerVersion,
        authorizationCodeTransactionLayer: lambda.ILayerVersion,
    }): lambdaNodeJS.NodejsFunction {
        const userRegistrationHandler = new lambdaNodeJS.NodejsFunction(this, 'UserRegistrationHandler', {
            functionName: 'UserRegistrationHandler',
            entry: 'lambda/user_registration/userRegistrationHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'userphoneinfolayer', 'opengatewaylayer', 'authorizationcodetransactionlayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,
            timeout: Duration.seconds(29),
            environment: {
                AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME: options.props.authorizationCodeTransactionDdb.tableName,

                USER_PHONE_INFO_TABLE_NAME: options.userPhoneInfoDdb.tableName,
                USER_REGISTRATION_TABLE_NAME: options.userRegistrationDdb.tableName,

                OPEN_GATEWAY_CLIENT_ID_PARAM_NAME: options.props.openGatewayClientId.parameterName,
                OPEN_GATEWAY_CLIENT_SECRET_PARAM_NAME: options.props.openGatewayClientSecret.parameterName,
                OPEN_GATEWAY_BASE_URL_PARAM_NAME: options.props.openGatewayBaseUrl.parameterName,
                OPEN_GATEWAY_AUTHORIZATION_CALLBACK_URL: `${options.props.authorizationCallbackUrl}`,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'UserRegistrationHandlerLogGroup', {
                logGroupName: '/aws/lambda/userRegistrationHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            layers: [options.props.powerToolsLayer, options.userPhoneInfoLayer, options.openGatewayLayer, options.authorizationCodeTransactionLayer]
        });

        userRegistrationHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem'],
            resources: [options.props.authorizationCodeTransactionDdb.tableArn]
        }));

        userRegistrationHandler.addToRolePolicy(
            new iam.PolicyStatement({
                actions: ['ssm:GetParameter'],
                resources: [options.props.openGatewayBaseUrl.parameterArn, options.props.openGatewayClientId.parameterArn, options.props.openGatewayClientSecret.parameterArn]
            })
        );

        userRegistrationHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem'],
            resources: [options.userRegistrationDdb.tableArn]
        }));

        return userRegistrationHandler
    }

    private createUserPhoneInfoDdb(): dynamob.TableV2 {
        return new dynamob.TableV2(this, 'UserPhoneInfoDdb', {
            tableName: 'UserPhoneInfoDdb',
            partitionKey: {
                name: 'id',
                type: dynamob.AttributeType.STRING
            },
            billing: dynamob.Billing.onDemand({}),
            removalPolicy: RemovalPolicy.DESTROY,
        });
    }

    private createUserRegistrationDdb(): dynamob.TableV2 {
        return new dynamob.TableV2(this, 'UserRegistrationDdb', {
            tableName: 'UserRegistrationDdb',
            partitionKey: {
                name: 'id',
                type: dynamob.AttributeType.STRING
            },
            billing: dynamob.Billing.onDemand({}),
            removalPolicy: RemovalPolicy.DESTROY,
        });
    }
}