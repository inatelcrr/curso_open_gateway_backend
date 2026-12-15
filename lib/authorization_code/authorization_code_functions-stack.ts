import { Stack, StackProps, RemovalPolicy, Duration } from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda"
import * as lambdaNodeJS from "aws-cdk-lib/aws-lambda-nodejs"
import * as logs from 'aws-cdk-lib/aws-logs';
import * as dynamodb from "aws-cdk-lib/aws-dynamodb"
import * as iam from "aws-cdk-lib/aws-iam"
import * as ssm from "aws-cdk-lib/aws-ssm"
import { Construct } from "constructs";

export interface AuthorizationCodeFunctionStackProps extends StackProps {
    powerToolsLayer: lambda.ILayerVersion;
}

export class AuthorizationCodeFunctionStack extends Stack {
    readonly authorizationCodeCallbackHandler: lambdaNodeJS.NodejsFunction
    readonly authorizationCodeTransactionHandler: lambdaNodeJS.NodejsFunction
    readonly openGatewayClientId: ssm.StringParameter
    readonly openGatewayClientSecret: ssm.StringParameter
    readonly openGatewayBaseUrl: ssm.StringParameter
    readonly authorizationCodeTransactionDdb: dynamodb.TableV2

    constructor(scope: Construct, id: string, props: AuthorizationCodeFunctionStackProps) {
        super(scope, id, props);

        const authorizationCodeTransactionLayerArn = ssm.StringParameter
            .valueForStringParameter(this, "/lambda/layers/authorization-code/version-arn")
        const authorizationCodeTransactionLayer = lambda.LayerVersion
            .fromLayerVersionArn(this, "AuthorizationCodeTransactionLayerRef", authorizationCodeTransactionLayerArn)

        const { openGatewayClientId, openGatewayClientSecret, openGatewayBaseUrl } = this.createOpenGatewayParameterStore()
        this.openGatewayClientId = openGatewayClientId
        this.openGatewayClientSecret = openGatewayClientSecret
        this.openGatewayBaseUrl = openGatewayBaseUrl

        this.authorizationCodeTransactionDdb = this.createAuthorizationCodeTransactionDdb()

        this.authorizationCodeCallbackHandler = this.createAuthorizationCodeCallbackHandler({
            authorizationCodeTransactionDdb: this.authorizationCodeTransactionDdb,
            props: props,
            authorizationCodeTransactionLayer: authorizationCodeTransactionLayer
        });

        this.authorizationCodeTransactionHandler = this.createAuthorizationCodeTransactionHandler({
            openGatewayClientId: openGatewayClientId,
            openGatewayBaseUrl: openGatewayBaseUrl,
            powerToolsLayer: props.powerToolsLayer,
            authorizationCodeTransactionDdb: this.authorizationCodeTransactionDdb,
            authorizationCodeTransactionLayer: authorizationCodeTransactionLayer,
        });
    }

    private createAuthorizationCodeCallbackHandler(options: {
        props: AuthorizationCodeFunctionStackProps,
        authorizationCodeTransactionLayer: lambda.ILayerVersion,
        authorizationCodeTransactionDdb: dynamodb.TableV2,
    }): lambdaNodeJS.NodejsFunction {
        const authorizationCodeCallbackHandler = new lambdaNodeJS.NodejsFunction(this, 'AuthorizationCodeCallbackHandler', {
            functionName: 'AuthorizationCodeCallbackHandler',
            entry: 'lambda/authorization_code/authorizationCodeCallbackHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'authorizationcodetransactionlayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,
            timeout: Duration.seconds(29),
            environment: {
                AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME: options.authorizationCodeTransactionDdb.tableName,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'AuthorizationCodeCallbackHandlerLogGroup', {
                logGroupName: '/aws/lambda/authorizationCodeCallbackHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            layers: [options.props.powerToolsLayer, options.authorizationCodeTransactionLayer]
        });

        authorizationCodeCallbackHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem'],
            resources: [options.authorizationCodeTransactionDdb.tableArn]
        }));

        return authorizationCodeCallbackHandler
    }

    private createAuthorizationCodeTransactionHandler(options: {
        openGatewayClientId: ssm.StringParameter,
        openGatewayBaseUrl: ssm.StringParameter,
        powerToolsLayer: lambda.ILayerVersion,
        authorizationCodeTransactionLayer: lambda.ILayerVersion,
        authorizationCodeTransactionDdb: dynamodb.TableV2,
    }): lambdaNodeJS.NodejsFunction {
        const authorizationCodeTransactionHandler = new lambdaNodeJS.NodejsFunction(this, 'AuthorizationCodeTransactionHandler', {
            functionName: 'AuthorizationCodeTransactionHandler',
            entry: 'lambda/authorization_code/authorizationCodeTransactionHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'authorizationcodetransactionlayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,
            timeout: Duration.seconds(29),
            environment: {
                AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME: options.authorizationCodeTransactionDdb.tableName,
                OPEN_GATEWAY_CLIENT_ID_PARAM_NAME: options.openGatewayClientId.parameterName,
                OPEN_GATEWAY_BASE_URL_PARAM_NAME: options.openGatewayBaseUrl.parameterName,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'AuthorizationCodeTransactionHandlerLogGroup', {
                logGroupName: '/aws/lambda/authorizationCodeTransactionHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            layers: [options.powerToolsLayer, options.authorizationCodeTransactionLayer]
        });

        authorizationCodeTransactionHandler.addToRolePolicy(
            new iam.PolicyStatement({
                actions: ['ssm:GetParameter'],
                resources: [options.openGatewayBaseUrl.parameterArn, options.openGatewayClientId.parameterArn]
            })
        );

        authorizationCodeTransactionHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:PutItem'],
            resources: [options.authorizationCodeTransactionDdb.tableArn]
        }));

        return authorizationCodeTransactionHandler
    }

    private createAuthorizationCodeTransactionDdb(): dynamodb.TableV2 {
        return new dynamodb.TableV2(this, 'AuthorizationCodeTransactionDdb', {
            tableName: 'AuthorizationCodeTransactionDdb',
            partitionKey: {
                name: 'id',
                type: dynamodb.AttributeType.STRING
            },
            billing: dynamodb.Billing.onDemand(),
            removalPolicy: RemovalPolicy.DESTROY,
            timeToLiveAttribute: 'ttl'
        });
    }

    private createOpenGatewayParameterStore(): {
        openGatewayClientId: ssm.StringParameter,
        openGatewayClientSecret: ssm.StringParameter,
        openGatewayBaseUrl: ssm.StringParameter
    } {
        const openGatewayClientId = new ssm.StringParameter(this, 'OpenGatewayClientId', {
            description: 'Open Gateway client id',
            parameterName: '/open-gateway/client-id',
            stringValue: 'Initial parameter value',
        });

        const openGatewayClientSecret = new ssm.StringParameter(this, 'OpenGatewayClientSecret', {
            description: 'Open Gateway client secret',
            parameterName: '/open-gateway/client-secret',
            stringValue: 'Initial parameter value',
        });

        const openGatewayBaseUrl = new ssm.StringParameter(this, 'OpenGatewayBaseUrl', {
            description: 'Open Gateway base URL',
            parameterName: '/open-gateway/base-url',
            stringValue: 'Initial parameter value',
        });

        return {
            openGatewayClientId: openGatewayClientId,
            openGatewayClientSecret: openGatewayClientSecret,
            openGatewayBaseUrl: openGatewayBaseUrl
        }
    }
}