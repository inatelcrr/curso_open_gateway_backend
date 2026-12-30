# Aplicação de backend para hospedar na AWS, desenvolvido durante o curso de capacitação em Open Gateway

🇺🇸 [Read in English](README.en.md)

Esse projeto é criado durante o curso de capacitação em Open Gateway, que pode ser conhecido nos links a seguir. O projeto em si é um backend construído com AWS CDK (TypeScript) para o app mobile de demonstração do **Open Gateway** (CAMARA). Ele oferece login sem senha com triggers de autenticação customizada do Amazon Cognito (Number Verification, SIM Swap, Device Swap), o fluxo OAuth authorization code com o Open Gateway, informações e cadastro do telefone do usuário (KYC Match) e uma API simulada de carona compartilhada.

· Desenvolvido pelo xGMobile - Centro de Competência EMBRAPII Inatel em Redes 5G e 6G.

📖 Deseja conhecer mais sobre Open Gateway? Conheça nossos **cursos de capacitação online**:
- [Capacitação em Open Gateway - Android](https://online.inatel.br/curso/capacitacao-em-open-gateway-android/)
- [Capacitação em Open Gateway - iOS](https://online.inatel.br/curso/capacitacao-em-open-gateway-ios/)

Os projetos dos aplicativos para dispositivos móveis se encontram nos seguintes repositórios:
- [Aplicativo Android](https://github.com/inatelcrr/curso_open_gateway_android)
- [Aplicativo iOS](https://github.com/inatelcrr/curso_open_gateway_ios)

Tags: Open Gateway, AWS, AWS Cloud Development Kit, AWS Lambda, TypeScript

## Requisitos

| Item | Versão |
|---|---|
| Node.js | 24 |
| npm | Incluído no Node.js |
| AWS CLI | v2, com credenciais configuradas para a conta de destino |
| AWS CDK | Instalado via `npm install` (`npx cdk`) |
| Docker | Em execução localmente. As layers Lambda são empacotadas em um contêiner Node.js 24 |
| Open Gateway | Credenciais de sandbox ou produção (client id, client secret e URL base) |

## Instalação

1. Clone o repositório e instale as dependências.

   ```bash
   git clone <url-do-repositorio>
   cd curso_open_gateway_backend
   npm install
   ```

2. Configure as credenciais da AWS e selecione a conta usada no deploy. O `bin/backend.ts` lê a conta de `CDK_DEFAULT_ACCOUNT`, que o CDK CLI preenche a partir das suas credenciais. A região é fixa em `sa-east-1`.

   ```bash
   aws configure            # ou: aws sso login --profile <perfil>
   export AWS_PROFILE=<perfil>
   ```

3. Faça o bootstrap da conta (somente na primeira vez).

   ```bash
   npx cdk bootstrap
   ```

4. Faça o deploy de todas as stacks.

   ```bash
   npx cdk deploy --all
   ```

5. Defina as credenciais do Open Gateway. O deploy cria os parâmetros no SSM com o valor provisório `Initial parameter value`. Substitua pelos valores reais (o client secret deve ser salvo como `SecureString` ou rotacionado pelo seu próprio processo):

   ```bash
   aws ssm put-parameter --region sa-east-1 --overwrite --name /open-gateway/client-id     --type String --value "<client-id>"
   aws ssm put-parameter --region sa-east-1 --overwrite --name /open-gateway/client-secret --type String --value "<client-secret>"
   aws ssm put-parameter --region sa-east-1 --overwrite --name /open-gateway/base-url      --type String --value "https://<host-do-open-gateway>/"
   ```

6. Use as URLs do API Gateway e o client id do app Cognito exibidos no deploy no `config.json` do app Android.

## Comandos úteis

| Comando | Descrição |
|---|---|
| `npm run build` | Compila o TypeScript |
| `npm run watch` | Compila a cada alteração |
| `npm run test` | Executa os testes unitários com Jest |
| `npx cdk diff` | Compara as stacks implantadas com o código local |
| `npx cdk synth` | Gera os templates CloudFormation |
| `npx cdk destroy --all` | Remove todas as stacks |

## Estrutura do projeto

```
bin/backend.ts   Entrada do app CDK (ligação das stacks, conta e região)
lib/             Stacks CDK
├── layers/               Lambda layers (Powertools, Open Gateway, auth code, user phone info)
├── authorization_code/   Funções do authorization code, tabela DynamoDB e API
├── authentication/       Funções de trigger de autenticação customizada do Cognito
├── user_registration/    Funções de informações e cadastro do telefone
├── ride_sharing/         Função de carona compartilhada e caronas de exemplo
└── api_gateway/          API mobile e user pool do Cognito
lambda/          Handlers das Lambdas, agrupados como em lib/
layers/          Código compartilhado empacotado como Lambda layers
test/            Testes Jest
```

## Notas de segurança

- Nunca versione credenciais do Open Gateway, chaves da AWS ou arquivos específicos da conta (`cdk.out/`, `.env`).
- As credenciais ficam no SSM Parameter Store e são lidas pelas funções em tempo de execução, com permissões IAM limitadas aos parâmetros que cada função precisa.
- Os telefones de carona em `lib/ride_sharing/ride_sharing-stack.ts` são dados de exemplo fictícios.
- As stacks usam `RemovalPolicy.DESTROY` nas tabelas DynamoDB. Altere antes de usar em produção.
