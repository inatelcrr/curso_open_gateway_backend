import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as ssm from 'aws-cdk-lib/aws-ssm';
import {Construct} from "constructs";

export class LambdaLayersStack extends cdk.Stack {
    readonly powerToolsLayer: lambda.ILayerVersion;

    constructor(scope: Construct, id: string, props?: cdk.StackProps) {
        super(scope, id, props);

        this.powerToolsLayer = this.importLambdaLayers().powerToolsLayer;

        this.createOpenGatewayLayer();

        this.createauthorizationCodeTransactionLayerLayer()

        this.createUserPhoneInfoLayerLayer()
    }

    private createUserPhoneInfoLayerLayer() {
        const userPhoneInfoLayer = new lambda.LayerVersion(this, 'UserPhoneInfoLayer', {
            layerVersionName: 'user-phone-info-layer',
            code: lambda.Code.fromAsset('.', {
                bundling: {
                    image: lambda.Runtime.NODEJS_24_X.bundlingImage,
                    command: [
                        'bash', '-c', [
                            'cd /asset-input',
                            'npm install',
                            './node_modules/.bin/tsc -p layers/user_phone_info/tsconfig.json',
                            'mkdir -p /asset-output/nodejs/node_modules/userphoneinfolayer',
                            'cp layers/user_phone_info/package.json /asset-output/nodejs/node_modules/userphoneinfolayer/',
                            'cp layers/user_phone_info/*.js /asset-output/nodejs/node_modules/userphoneinfolayer/',
                            'cp layers/user_phone_info/*.d.ts /asset-output/nodejs/node_modules/userphoneinfolayer/ 2>/dev/null || true'
                        ].join(' && ')
                    ]
                }
            }),
            compatibleRuntimes: [lambda.Runtime.NODEJS_24_X],
            description: 'UserPhoneInfoLayer',
            removalPolicy: cdk.RemovalPolicy.RETAIN
        });

        new ssm.StringParameter(this, 'UserPhoneInfoLayerVersionArn', {
            parameterName: '/lambda/layers/user-phone-info/version-arn',
            stringValue: userPhoneInfoLayer.layerVersionArn,
            description: 'UserPhoneInfoLayer ARN'
        });

        return userPhoneInfoLayer
    }

    private createOpenGatewayLayer() {
        const openGatewayLayer = new lambda.LayerVersion(this, 'OpenGatewayLayer', {
            layerVersionName: 'open-gateway-layer',
            code: lambda.Code.fromAsset('.', {
                bundling: {
                    image: lambda.Runtime.NODEJS_24_X.bundlingImage,
                    command: [
                        'bash', '-c', [
                            'cd /asset-input',
                            'npm install',
                            './node_modules/.bin/tsc -p layers/open_gateway/tsconfig.json',
                            'mkdir -p /asset-output/nodejs/node_modules/opengatewaylayer',
                            'cp layers/open_gateway/package.json /asset-output/nodejs/node_modules/opengatewaylayer/',
                            'cp layers/open_gateway/*.js /asset-output/nodejs/node_modules/opengatewaylayer/',
                            'cp layers/open_gateway/*.d.ts /asset-output/nodejs/node_modules/opengatewaylayer/ 2>/dev/null || true'
                        ].join(' && ')
                    ]
                }
            }),
            compatibleRuntimes: [lambda.Runtime.NODEJS_24_X],
            description: 'OpenGatewayLayer',
            removalPolicy: cdk.RemovalPolicy.RETAIN
        });

        new ssm.StringParameter(this, 'OpenGatewayLayerVersionArn', {
            parameterName: '/lambda/layers/open-gateway/version-arn',
            stringValue: openGatewayLayer.layerVersionArn,
            description: 'OpenGatewayLayer ARN'
        });

        return openGatewayLayer
    }

    private createauthorizationCodeTransactionLayerLayer() {
        const authorizationCodeTransactionLayer = new lambda.LayerVersion(this, 'AuthorizationCodeTransactionLayer', {
            layerVersionName: 'authorization-code-transaction-layer',
            code: lambda.Code.fromAsset('.', {
                bundling: {
                    image: lambda.Runtime.NODEJS_24_X.bundlingImage,
                    command: [
                        'bash', '-c', [
                            'cd /asset-input',
                            'npm install',
                            './node_modules/.bin/tsc -p layers/authorization_code/tsconfig.json',
                            'mkdir -p /asset-output/nodejs/node_modules/authorizationcodetransactionlayer',
                            'cp layers/authorization_code/package.json /asset-output/nodejs/node_modules/authorizationcodetransactionlayer/',
                            'cp layers/authorization_code/*.js /asset-output/nodejs/node_modules/authorizationcodetransactionlayer/',
                            'cp layers/authorization_code/*.d.ts /asset-output/nodejs/node_modules/authorizationcodetransactionlayer/ 2>/dev/null || true'
                        ].join(' && ')
                    ]
                }
            }),
            compatibleRuntimes: [lambda.Runtime.NODEJS_24_X],
            description: 'AuthorizationCodeTransactionLayer',
            removalPolicy: cdk.RemovalPolicy.RETAIN
        });

        new ssm.StringParameter(this, 'AuthorizationCodeTransactionLayerVersionArn', {
            parameterName: '/lambda/layers/authorization-code/version-arn',
            stringValue: authorizationCodeTransactionLayer.layerVersionArn,
            description: 'AuthorizationCodeTransactionLayer ARN'
        });

        return authorizationCodeTransactionLayer
    }

    private importLambdaLayers(): {
        powerToolsLayer: lambda.ILayerVersion
    } {
        //https://docs.aws.amazon.com/powertools/typescript/latest/getting-started/lambda-layers/#layer-arns
        //aws lambda get-layer-version-by-arn --arn arn:aws:lambda:us-east-1:094274105915:layer:AWSLambdaPowertoolsTypeScriptV2:45 --region us-east-1
        const powerToolsLayer = lambda.LayerVersion.fromLayerVersionArn(
            this,
            'PowerToolsLayerRef',
            `arn:aws:lambda:${cdk.Stack.of(this).region}:094274105915:layer:AWSLambdaPowertoolsTypeScriptV2:45`
        );

        return {
            powerToolsLayer: powerToolsLayer
        }
    }    
}