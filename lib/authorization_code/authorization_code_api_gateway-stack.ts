import { Stack, StackProps, RemovalPolicy } from "aws-cdk-lib";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as lambdaNodeJS from "aws-cdk-lib/aws-lambda-nodejs"
import * as logs from "aws-cdk-lib/aws-logs"
import { Construct } from "constructs";

export interface AuthorizationCodeApiGatewayStackProps extends StackProps {
    authorizationCodeCallbackHandler: lambdaNodeJS.NodejsFunction
    authorizationCodeTransactionHandler: lambdaNodeJS.NodejsFunction
}

export class AuthorizationCodeApiGatewayStack extends Stack {
    readonly authorizationCallbackUrl: string

    private static readonly AUTHORIZATION_CODE_API_GW_LOG_GROUP_NAME = '/aws/api/AuthorizationCodeAPIGW';
    private static readonly AUTHORIZATION_CODE_API_GATEWAY_NAME = 'AuthorizationCodeAPIGW';
    private static readonly AUTHORIZATION_CODE_CALLBACK_RESOURCE = 'authorizationcodecallback';
    private static readonly AUTHORIZATION_CODE_TRANSACTIONS_RESOURCE = 'authorizationcodetransactions';

    constructor(scope: Construct, id: string, props: AuthorizationCodeApiGatewayStackProps) {
        super(scope, id, props);

        const authorizationCodeApiGateway = this.createAuthorizationCodeCallbackApiGateway(props);

        this.authorizationCallbackUrl = `${authorizationCodeApiGateway.url}authorizationcodecallback`
        
        this.createAuthorizationCodeCallbackResource(props, authorizationCodeApiGateway);
        this.createAuthorizationCodeTransactionResource(props, authorizationCodeApiGateway);
    }

    private createAuthorizationCodeCallbackResource(props: AuthorizationCodeApiGatewayStackProps, api: apigateway.RestApi) {
        const lambdaIntegration = new apigateway.LambdaIntegration(props.authorizationCodeCallbackHandler, {
            requestParameters: {
                'integration.request.header.requestId': 'method.request.header.requestId',
                'integration.request.querystring.code': 'method.request.querystring.code',
                'integration.request.querystring.state': 'method.request.querystring.state',
                'integration.request.querystring.error': 'method.request.querystring.error',
                'integration.request.querystring.error_description': 'method.request.querystring.error_description'
            }
        });

        const authorizationCodecallbackResource = api.root.addResource(AuthorizationCodeApiGatewayStack.AUTHORIZATION_CODE_CALLBACK_RESOURCE);

        authorizationCodecallbackResource.addMethod('GET', lambdaIntegration, {
            requestParameters: {
                'method.request.header.requestId': false,
                'method.request.querystring.code': false,
                'method.request.querystring.state': true,
                'method.request.querystring.error': false,
                'method.request.querystring.error_description': false
            },
            requestValidatorOptions: {
                validateRequestParameters: true
            },
        });
    }

    private createAuthorizationCodeTransactionResource(props: AuthorizationCodeApiGatewayStackProps, api: apigateway.RestApi) {
        const lambdaIntegration = new apigateway.LambdaIntegration(props.authorizationCodeTransactionHandler, {
            requestParameters: {
                'integration.request.header.requestId': 'method.request.header.requestId'
            }
        });

        const authorizationCodeTransactionsResource = api.root.addResource(AuthorizationCodeApiGatewayStack.AUTHORIZATION_CODE_TRANSACTIONS_RESOURCE);

        authorizationCodeTransactionsResource.addMethod('POST', lambdaIntegration, {
            requestParameters: {
                'method.request.header.requestId': false
            },
        });
    }

    private createAuthorizationCodeCallbackApiGateway(props: AuthorizationCodeApiGatewayStackProps) {
        const logGroup = new logs.LogGroup(this, AuthorizationCodeApiGatewayStack.AUTHORIZATION_CODE_API_GW_LOG_GROUP_NAME, {
            logGroupName: AuthorizationCodeApiGatewayStack.AUTHORIZATION_CODE_API_GW_LOG_GROUP_NAME,
            retention: logs.RetentionDays.ONE_MONTH,
            removalPolicy: RemovalPolicy.DESTROY
        });
        const authorizationCodeApiGateway = new apigateway.RestApi(this, AuthorizationCodeApiGatewayStack.AUTHORIZATION_CODE_API_GATEWAY_NAME, {
            restApiName: AuthorizationCodeApiGatewayStack.AUTHORIZATION_CODE_API_GATEWAY_NAME,
            description: AuthorizationCodeApiGatewayStack.AUTHORIZATION_CODE_API_GATEWAY_NAME,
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

        return authorizationCodeApiGateway;
    }
}