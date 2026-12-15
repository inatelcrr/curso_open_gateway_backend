import { Stack, StackProps, RemovalPolicy, Duration } from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda"
import * as lambdaNodeJS from "aws-cdk-lib/aws-lambda-nodejs"
import * as logs from 'aws-cdk-lib/aws-logs';
import * as dynamob from "aws-cdk-lib/aws-dynamodb"
import * as iam from "aws-cdk-lib/aws-iam"
import * as ssm from "aws-cdk-lib/aws-ssm"
import { Construct } from "constructs";

export interface SigninTriggerFunctionsStackProps extends StackProps {
    powerToolsLayer: lambda.ILayerVersion
    authorizationCodeTransactionDdb: dynamob.TableV2
    userPhoneInfoDdb: dynamob.TableV2
    userRegistrationDdb: dynamob.TableV2
    authorizationCallbackUrl: string
    openGatewayClientId: ssm.StringParameter
    openGatewayClientSecret: ssm.StringParameter
    openGatewayBaseUrl: ssm.StringParameter
}

export class SigninTriggerFunctionsStack extends Stack {
    readonly verifyAuthChallengeResponseHandler: lambdaNodeJS.NodejsFunction
    readonly createAuthChallengeHandler: lambdaNodeJS.NodejsFunction
    readonly defineAuthChallengeHandler: lambdaNodeJS.NodejsFunction
    readonly preAuthenticationHandler: lambdaNodeJS.NodejsFunction
    readonly preTokenGenerationHandler: lambdaNodeJS.NodejsFunction
    readonly preSignUpHandler: lambdaNodeJS.NodejsFunction
    readonly postConfirmationHandler: lambdaNodeJS.NodejsFunction

    constructor(scope: Construct, id: string, props: SigninTriggerFunctionsStackProps) {
        super(scope, id, props);

        const authorizationCodeTransactionLayerArn = ssm.StringParameter
            .valueForStringParameter(this, "/lambda/layers/authorization-code/version-arn")
        const authorizationCodeTransactionLayer = lambda.LayerVersion
            .fromLayerVersionArn(this, "AuthorizationCodeTransactionLayerRef", authorizationCodeTransactionLayerArn)

        const openGatewayLayerArn = ssm.StringParameter
            .valueForStringParameter(this, "/lambda/layers/open-gateway/version-arn")
        const openGatewayLayer = lambda.LayerVersion
            .fromLayerVersionArn(this, "OpenGatewayLayerRef", openGatewayLayerArn)

        const userPhoneInfoLayerArn = ssm.StringParameter
            .valueForStringParameter(this, "/lambda/layers/user-phone-info/version-arn")
        const userPhoneInfoLayer = lambda.LayerVersion
            .fromLayerVersionArn(this, "UserPhoneInfoLayerRef", userPhoneInfoLayerArn)

        this.verifyAuthChallengeResponseHandler = this.createVerifyAuthChallengeResponseHandler({
            props: props,
            openGatewayLayer: openGatewayLayer,
            authorizationCodeTransactionLayer: authorizationCodeTransactionLayer,
            userPhoneInfoLayer: userPhoneInfoLayer,
            openGatewayClientId: props.openGatewayClientId,
            openGatewayClientSecret: props.openGatewayClientSecret,
            openGatewayBaseUrl: props.openGatewayBaseUrl
        });

        this.createAuthChallengeHandler = this.createCreateAuthChallengeHandler({
            props: props,
        })

        this.defineAuthChallengeHandler = this.createDefineAuthChallengeHandler({
            props: props,
        })

        this.preAuthenticationHandler = this.createPreAuthenticationHandler({
            props: props,
            userPhoneInfoLayer: userPhoneInfoLayer
        });

        this.preTokenGenerationHandler = this.createPreTokenGenerationHandler({
            props: props,
            authorizationCodeTransactionLayer: authorizationCodeTransactionLayer
        });

        this.preSignUpHandler = this.createPreSignUpHandler({
            props: props,
            openGatewayLayer: openGatewayLayer,
            authorizationCodeTransactionLayer: authorizationCodeTransactionLayer,
            openGatewayClientId: props.openGatewayClientId,
            openGatewayClientSecret: props.openGatewayClientSecret,
            openGatewayBaseUrl: props.openGatewayBaseUrl
        });

        this.postConfirmationHandler = this.createPostConfirmationHandler({
            props: props, 
            userPhoneInfoLayer: userPhoneInfoLayer
        });
    }

    private createVerifyAuthChallengeResponseHandler(options: {
        props: SigninTriggerFunctionsStackProps,
        openGatewayLayer: lambda.ILayerVersion,
        authorizationCodeTransactionLayer: lambda.ILayerVersion,
        userPhoneInfoLayer: lambda.ILayerVersion,
        openGatewayClientId: ssm.StringParameter,
        openGatewayClientSecret: ssm.StringParameter,
        openGatewayBaseUrl: ssm.StringParameter
    }) {
        const verifyAuthChallengeResponseHandler = new lambdaNodeJS.NodejsFunction(this, 'VerifyAuthChallengeResponseHandler', {
            functionName: 'VerifyAuthChallengeResponseHandler',
            entry: 'lambda/authentication/verifyAuthChallengeResponseHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,                
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'authorizationcodetransactionlayer', 'opengatewaylayer', 'userphoneinfolayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,
            timeout: Duration.seconds(30),
            environment: {
                AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME: options.props.authorizationCodeTransactionDdb.tableName,

                USER_PHONE_INFO_TABLE_NAME: options.props.userPhoneInfoDdb.tableName,
                USER_REGISTRATION_TABLE_NAME: options.props.userRegistrationDdb.tableName,

                OPEN_GATEWAY_CLIENT_ID_PARAM_NAME: options.openGatewayClientId.parameterName,
                OPEN_GATEWAY_CLIENT_SECRET_PARAM_NAME: options.openGatewayClientSecret.parameterName,
                OPEN_GATEWAY_BASE_URL_PARAM_NAME: options.openGatewayBaseUrl.parameterName,
                OPEN_GATEWAY_AUTHORIZATION_CALLBACK_URL: `${options.props.authorizationCallbackUrl}`,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'VerifyAuthChallengeResponseHandlerLogGroup', {
                logGroupName: '/aws/lambda/verifyAuthChallengeResponseHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            tracing: lambda.Tracing.ACTIVE,
            layers: [options.props.powerToolsLayer, options.authorizationCodeTransactionLayer, options.openGatewayLayer, options.userPhoneInfoLayer]
        });

        verifyAuthChallengeResponseHandler.addToRolePolicy(
            new iam.PolicyStatement({
                actions: ['ssm:GetParameter'],
                resources: [options.openGatewayBaseUrl.parameterArn, options.openGatewayClientId.parameterArn, options.openGatewayClientSecret.parameterArn]
            })
        );

        verifyAuthChallengeResponseHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem'],
            resources: [options.props.userPhoneInfoDdb.tableArn]
        }));

        verifyAuthChallengeResponseHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:DeleteItem', 'dynamodb:UpdateItem'],
            resources: [options.props.authorizationCodeTransactionDdb.tableArn]
        }));

        return verifyAuthChallengeResponseHandler
    }

    private createPreSignUpHandler(options: {
        props: SigninTriggerFunctionsStackProps, 
        openGatewayLayer: lambda.ILayerVersion, 
        authorizationCodeTransactionLayer: lambda.ILayerVersion,
        openGatewayClientId: ssm.StringParameter,
        openGatewayClientSecret: ssm.StringParameter,
        openGatewayBaseUrl: ssm.StringParameter
    }): lambdaNodeJS.NodejsFunction {
        const preSignUpHandler = new lambdaNodeJS.NodejsFunction(this, 'PreSignUpHandler', {
            functionName: 'PreSignUpHandler',
            entry: 'lambda/authentication/preSignUpHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'authorizationcodetransactionlayer', 'opengatewaylayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,            
            timeout: Duration.seconds(30),
            environment: {
                AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME: options.props.authorizationCodeTransactionDdb.tableName,

                OPEN_GATEWAY_CLIENT_ID_PARAM_NAME: options.openGatewayClientId.parameterName,
                OPEN_GATEWAY_CLIENT_SECRET_PARAM_NAME: options.openGatewayClientSecret.parameterName,
                OPEN_GATEWAY_BASE_URL_PARAM_NAME: options.openGatewayBaseUrl.parameterName,

                OPEN_GATEWAY_AUTHORIZATION_CALLBACK_URL: `${options.props.authorizationCallbackUrl}`,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'PreSignUpHandlerLogGroup', {
                logGroupName: '/aws/lambda/preSignUpHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            tracing: lambda.Tracing.ACTIVE,
            layers: [options.props.powerToolsLayer, options.authorizationCodeTransactionLayer, options.openGatewayLayer]
        });

        preSignUpHandler.addToRolePolicy(
            new iam.PolicyStatement({
                actions: ['ssm:GetParameter'],
                resources: [options.openGatewayBaseUrl.parameterArn, options.openGatewayClientId.parameterArn, options.openGatewayClientSecret.parameterArn]
            })
        );

        preSignUpHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem'],
            resources: [options.props.authorizationCodeTransactionDdb.tableArn]
        }));

        return preSignUpHandler
    }

    private createCreateAuthChallengeHandler(options: {
        props: SigninTriggerFunctionsStackProps
    }): lambdaNodeJS.NodejsFunction {
        return new lambdaNodeJS.NodejsFunction(this, 'CreateAuthChallengeHandler', {
            functionName: 'CreateAuthChallengeHandler',
            entry: 'lambda/authentication/createAuthChallengeHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,            
            timeout: Duration.seconds(30),
            environment: {
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'CreateAuthChallengeHandlerLogGroup', {
                logGroupName: '/aws/lambda/createAuthChallengeHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            tracing: lambda.Tracing.ACTIVE,
            layers: [options.props.powerToolsLayer]
        });
    }

    private createDefineAuthChallengeHandler(options: {
        props: SigninTriggerFunctionsStackProps
    }): lambdaNodeJS.NodejsFunction {
        return new lambdaNodeJS.NodejsFunction(this, 'DefineAuthChallengeHandler', {
            functionName: 'DefineAuthChallengeHandler',
            entry: 'lambda/authentication/defineAuthChallengeHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,            
            timeout: Duration.seconds(30),
            environment: {
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'DefineAuthChallengeHandlerLogGroup', {
                logGroupName: '/aws/lambda/DefineAuthChallengeHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            tracing: lambda.Tracing.ACTIVE,
            layers: [options.props.powerToolsLayer]
        });
    }

    private createPreAuthenticationHandler(options: {
        props: SigninTriggerFunctionsStackProps,
        userPhoneInfoLayer: lambda.ILayerVersion
    }): lambdaNodeJS.NodejsFunction {
        const preAuthenticationHandler = new lambdaNodeJS.NodejsFunction(this, 'PreAuthenticationHandler', {
            functionName: 'PreAuthenticationHandler',
            entry: 'lambda/authentication/preAuthenticationHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'userphoneinfolayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,
            timeout: Duration.seconds(30),
            environment: {
                USER_PHONE_INFO_TABLE_NAME: options.props.userPhoneInfoDdb.tableName,
                USER_REGISTRATION_TABLE_NAME: options.props.userRegistrationDdb.tableName,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'PreAuthenticationHandlerLogGroup', {
                logGroupName: '/aws/lambda/preAuthenticationHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            tracing: lambda.Tracing.ACTIVE,
            layers: [options.props.powerToolsLayer, options.userPhoneInfoLayer]
        });

        preAuthenticationHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem'],
            resources: [options.props.userPhoneInfoDdb.tableArn]
        }));

        return preAuthenticationHandler
    }

    private createPreTokenGenerationHandler(options: {
        props: SigninTriggerFunctionsStackProps,
        authorizationCodeTransactionLayer: lambda.ILayerVersion
    }): lambdaNodeJS.NodejsFunction {
        const preTokenGenerationHandler = new lambdaNodeJS.NodejsFunction(this, 'PreTokenGenerationHandler', {
            functionName: 'PreTokenGenerationHandler',
            entry: 'lambda/authentication/preTokenGenerationHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'authorizationcodetransactionlayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,
            timeout: Duration.seconds(30),
            environment: {
                AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME: options.props.authorizationCodeTransactionDdb.tableName
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'PreTokenGenerationHandlerLogGroup', {
                logGroupName: '/aws/lambda/preTokenGenerationHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            tracing: lambda.Tracing.ACTIVE,
            layers: [options.props.powerToolsLayer, options.authorizationCodeTransactionLayer]
        });

        preTokenGenerationHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem'],
            resources: [options.props.authorizationCodeTransactionDdb.tableArn]
        }));

        return preTokenGenerationHandler
    }

    private createPostConfirmationHandler(options: {
        props: SigninTriggerFunctionsStackProps, 
        userPhoneInfoLayer: lambda.ILayerVersion
    }):  lambdaNodeJS.NodejsFunction {
        const postConfirmationHandler = new lambdaNodeJS.NodejsFunction(this, 'PostConfirmationHandler', {
            functionName: 'PostConfirmationHandler',
            entry: 'lambda/authentication/postConfirmationHandler.ts',
            handler: 'handler',
            bundling: {
                minify: true,
                sourceMap: false,
                externalModules: ['@aws-sdk/*', '@aws-lambda-powertools/*', 'userphoneinfolayer'],
            },
            memorySize: 512,
            runtime: lambda.Runtime.NODEJS_24_X,
            timeout: Duration.seconds(30),
            environment: {
                USER_PHONE_INFO_TABLE_NAME: options.props.userPhoneInfoDdb.tableName,
                USER_REGISTRATION_TABLE_NAME: options.props.userRegistrationDdb.tableName,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'PostConfirmationHandlerLogGroup', {
                logGroupName: '/aws/lambda/postConfirmationHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            tracing: lambda.Tracing.ACTIVE,
            layers: [options.props.powerToolsLayer, options.userPhoneInfoLayer]
        });

        postConfirmationHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem', 'dynamodb:PutItem'],
            resources: [options.props.userPhoneInfoDdb.tableArn]
        }));

        return postConfirmationHandler
    }
}