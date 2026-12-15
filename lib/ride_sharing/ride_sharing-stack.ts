import { Stack, StackProps, RemovalPolicy, Duration } from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda"
import * as lambdaNodeJS from "aws-cdk-lib/aws-lambda-nodejs"
import * as logs from 'aws-cdk-lib/aws-logs';
import * as dynamob from "aws-cdk-lib/aws-dynamodb"
import * as iam from "aws-cdk-lib/aws-iam"
import * as ssm from "aws-cdk-lib/aws-ssm"
import * as cr from "aws-cdk-lib/custom-resources";
import { Construct } from "constructs";

export interface RideSharingStackProps extends StackProps {
    powerToolsLayer: lambda.ILayerVersion;
    userPhoneInfoDdb: dynamob.TableV2
    userRegistrationDdb: dynamob.TableV2
    authorizationCodeTransactionDdb: dynamob.TableV2
    authorizationCallbackUrl: string
    openGatewayClientId: ssm.StringParameter
    openGatewayClientSecret: ssm.StringParameter
    openGatewayBaseUrl: ssm.StringParameter
}

export class RideSharingStack extends Stack {
    readonly rideSharingHandler: lambdaNodeJS.NodejsFunction

    constructor(scope: Construct, id: string, props: RideSharingStackProps) {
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

        this.createRideSharingDdb()
        this.createRideSharingDdb2()
        const rideSharingDdb = this.createRideSharingDdb3()

        this.rideSharingHandler = this.createRideSharingHandler({
            props: props,
            rideSharingDdb: rideSharingDdb,
            userPhoneInfoDdb: props.userPhoneInfoDdb,
            userRegistrationDdb: props.userRegistrationDdb,
            userPhoneInfoLayer: userPhoneInfoLayer,
            openGatewayLayer: openGatewayLayer,
            authorizationCodeTransactionLayer: authorizationCodeTransactionLayer
        })

        this.populateRideSharingDdb(rideSharingDdb)
    }

    private createRideSharingHandler(options: {
        props: RideSharingStackProps,
        rideSharingDdb: dynamob.TableV2,
        userPhoneInfoDdb: dynamob.TableV2,
        userRegistrationDdb: dynamob.TableV2,
        userPhoneInfoLayer: lambda.ILayerVersion,
        openGatewayLayer: lambda.ILayerVersion,
        authorizationCodeTransactionLayer: lambda.ILayerVersion,
    }): lambdaNodeJS.NodejsFunction {
        const rideSharingHandler = new lambdaNodeJS.NodejsFunction(this, 'RideSharingHandler', {
            functionName: 'RideSharingHandler',
            entry: 'lambda/ride_sharing/rideSharingHandler.ts',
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

                RIDE_SHARING_TABLE_NAME: options.rideSharingDdb.tableName,

                OPEN_GATEWAY_CLIENT_ID_PARAM_NAME: options.props.openGatewayClientId.parameterName,
                OPEN_GATEWAY_CLIENT_SECRET_PARAM_NAME: options.props.openGatewayClientSecret.parameterName,
                OPEN_GATEWAY_BASE_URL_PARAM_NAME: options.props.openGatewayBaseUrl.parameterName,
                OPEN_GATEWAY_AUTHORIZATION_CALLBACK_URL: `${options.props.authorizationCallbackUrl}`,
            },
            loggingFormat: lambda.LoggingFormat.JSON,
            systemLogLevelV2: lambda.SystemLogLevel.INFO,
            applicationLogLevelV2: lambda.ApplicationLogLevel.DEBUG,
            logGroup: new logs.LogGroup(this, 'UserRegistrationHandlerLogGroup', {
                logGroupName: '/aws/lambda/rideSharingHandler',
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: RemovalPolicy.DESTROY
            }),
            layers: [options.props.powerToolsLayer, options.userPhoneInfoLayer, options.openGatewayLayer, options.authorizationCodeTransactionLayer]
        });

        rideSharingHandler.addToRolePolicy(
            new iam.PolicyStatement({
                actions: ['ssm:GetParameter'],
                resources: [options.props.openGatewayBaseUrl.parameterArn, options.props.openGatewayClientId.parameterArn, options.props.openGatewayClientSecret.parameterArn]
            })
        );

        rideSharingHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem'],
            resources: [options.props.authorizationCodeTransactionDdb.tableArn]
        }));

        rideSharingHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem'],
            resources: [options.userRegistrationDdb.tableArn]
        }));

        rideSharingHandler.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:GetItem', 'dynamodb:Scan'],
            resources: [options.rideSharingDdb.tableArn]
        }));

        return rideSharingHandler
    }

    private createRideSharingDdb(): dynamob.TableV2 {
        return new dynamob.TableV2(this, 'RideSharingDdb', {
            tableName: 'RideSharingDdb',
            partitionKey: {
                name: 'id',
                type: dynamob.AttributeType.STRING
            },
            billing: dynamob.Billing.onDemand({}),
            removalPolicy: RemovalPolicy.DESTROY,
        });
    }

    private createRideSharingDdb2(): dynamob.TableV2 {
        return new dynamob.TableV2(this, 'RideSharingDdb2', {
            tableName: 'RideSharingDdb2',
            partitionKey: {
                name: 'id',
                type: dynamob.AttributeType.STRING
            },
            billing: dynamob.Billing.onDemand({}),
            removalPolicy: RemovalPolicy.DESTROY,
        });
    }

    private createRideSharingDdb3(): dynamob.TableV2 {
        return new dynamob.TableV2(this, 'RideSharingDdb3', {
            tableName: 'RideSharingDdb3',
            partitionKey: {
                name: 'id',
                type: dynamob.AttributeType.STRING
            },
            billing: dynamob.Billing.onDemand({}),
            removalPolicy: RemovalPolicy.DESTROY,
        });
    }

    private populateRideSharingDdb(rideSharingDdb: dynamob.TableV2) {
        const seedItems = [
            { id: "ride-5", destination: "Rodoviária", origin: "Escola", car: "Honda Civic", driver: "Ana", driverPhoneNumber: "+5535999998882" },
            { id: "ride-6", destination: "Centro", origin: "Prefeitura", car: "VW Gol", driver: "Antônio", driverPhoneNumber: "+5535999998881" },
            { id: "ride-7", destination: "Prefeitura", origin: "Mercado", car: "Fiat Pálio", driver: "Sofia", driverPhoneNumber: "+5535999998883" },
            { id: "ride-8", destination: "Centro", origin: "Mercado", car: "Chevrolet Sonic", driver: "Gustavo", driverPhoneNumber: "+5535999998884" },
        ];

        seedItems.forEach((item, idx) => {
            new cr.AwsCustomResource(this, `SeedItemx${idx}`, {
                onCreate: {
                    service: "DynamoDB",
                    action: "putItem",
                    parameters: {
                        TableName: rideSharingDdb.tableName,
                        Item: {
                            id: { S: item.id },
                            destination: { S: item.destination },
                            origin: { S: item.origin },
                            car: { S: item.car },
                            driver: { S: item.driver },
                            driverPhoneNumber: { S: item.driverPhoneNumber },
                        },
                        ConditionExpression: "attribute_not_exists(id)",
                    },
                    physicalResourceId: cr.PhysicalResourceId.of(`seedx-${item.id}`),
                    ignoreErrorCodesMatching: "ConditionalCheckFailedException",
                },
                policy: cr.AwsCustomResourcePolicy.fromSdkCalls({
                    resources: [rideSharingDdb.tableArn],
                }),
            });
        });
    }
}