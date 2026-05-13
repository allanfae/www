# Azeroth TBC Portal

Portal de contas para servidor privado World of Warcraft The Burning Crusade 2.4.3, feito em Node.js + Express com frontend estatico.

## Recursos

- Visual responsivo com tema The Burning Crusade.
- Registro de conta via Remote Administration (RA).
- Gravacao de email e expansao TBC no banco `realmd`.
- Login web usando `sha_pass_hash` padrao MaNGOS/CMaNGOS.
- Recuperacao de senha por nome da conta + email registrado.
- Status do realm e total de contas.
- Estrutura pronta para GitHub com `.env.example` e `.gitignore`.

## Requisitos

- Node.js 18 ou superior.
- MySQL/MariaDB com banco `tbcrealmd`.
- Servidor MaNGOS/CMaNGOS com RA habilitado para criacao de contas.

## Instalar

```bash
npm install
```

Copie o arquivo de exemplo:

```bash
copy .env.example .env
```

Edite o `.env` com os dados do banco, RA, nome do servidor e realmlist.

## Rodar

```bash
npm start
```

Acesse:

```text
http://localhost:3000
```

## Configuracao importante

`SESSION_SECRET` deve ser trocado antes de publicar.

`REALMLIST` controla o IP/domino mostrado na pagina:

```env
REALMLIST=seu-ip-ou-dominio
```

O registro usa RA:

```env
RA_HOST=127.0.0.1
RA_PORT=3443
RA_USER=administrator
RA_PASS=administrator
```

A recuperacao altera diretamente o campo `sha_pass_hash` da tabela `account`, usando:

```text
SHA1(UPPER(username) + ":" + UPPER(password))
```

## GitHub

Nao envie o `.env`. Ele ja esta ignorado pelo `.gitignore`.

Fluxo sugerido:

```bash
git init
git add .
git commit -m "Initial TBC account portal"
```
