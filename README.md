# Gestão de Ativos de TI

Sistema web completo de controle patrimonial e inventário de equipamentos de TI, com banco de dados real, autenticação por perfil, histórico de movimentações, manutenção, descarte, relatórios e etiquetas com QR Code.

**[Manual do usuário ilustrado](docs/manual-do-usuario.md)** — passo a passo para operar cada tela e administrar o sistema. Na aplicação, o manual fica em **Ajuda e manual**, na parte inferior do menu lateral.

## Requisitos

- **Instalador:** Windows 10 ou 11, x64. Inclui Node.js e as dependências.
- **Código-fonte:** Node.js 22 LTS e npm, em Windows, Linux ou macOS.

## Instalar no Windows

1. Baixe o arquivo `Gestao-de-Ativos-de-TI-1.0.0-windows-x64.exe` em [Releases](https://github.com/fernando-leal/gestao-de-ativos-ti/releases).
2. Execute o instalador e depois abra **Gestão de Ativos de TI** no menu Iniciar.
3. No primeiro uso, informe nome, e-mail e senha para criar seu administrador. A senha não é exibida em texto.
4. Acesse [http://localhost:3040](http://localhost:3040) e entre com a conta criada. Mantenha a janela do sistema aberta enquanto estiver usando. Feche-a para parar o servidor.

O instalador é executado no perfil do usuário. Dados e anexos ficam em `%LOCALAPPDATA%\GestaoDeAtivosTI`, separados dos arquivos do programa e preservados na desinstalação. O executável não tem assinatura digital; confira a origem do download e o SHA-256 da release.

## Executar a partir do código-fonte

```bash
npm ci
npm run setup
npm start
```

Acesse **http://localhost:3000**. `npm run setup` é necessário apenas na primeira instalação e solicita os dados da conta de administrador. O banco começa sem usuários pré-criados ou registros patrimoniais. Depois de entrar, configure as categorias, locais e demais cadastros.

`npm test` executa os testes de integração em um banco SQLite descartável, sem alterar o inventário de uso.

Para usar outra porta:

```bash
# Windows PowerShell
$env:PORT=8080; npm start

# Linux / macOS
PORT=8080 npm start
```

Por padrão, o servidor só aceita conexões no próprio computador. Em uma implantação gerenciada, `HOST` permite mudar o endereço de escuta e `DATA_DIR` e `UPLOAD_DIR` permitem guardar os dados em diretórios persistentes fora do código.

## Principais recursos

- **Dashboard** com 11 indicadores, 5 gráficos interativos, alertas e atividades recentes.
- **Equipamentos** com código automático, patrimônio e série únicos, especificações técnicas por categoria, campos personalizados, anexos e ficha completa.
- **Estoque** em tabela ou cartões, filtros avançados, ordenação, seleção múltipla e transferência em lote.
- **Mapa visual** de unidades e salas, com atalho para a ficha de cada sala.
- **Locais**: unidades, departamentos e salas, com listas de equipamentos e transferências.
- **Colaboradores** com equipamentos vinculados, histórico e ficha para impressão.
- **Movimentações**: entrega, devolução, empréstimo, transferência, entrada e manutenção, com validações de negócio.
- **Manutenção** com ciclo de vida completo (aberta, em andamento, concluída ou sem reparo).
- **Descarte** com solicitação, aprovação por permissão e baixa patrimonial com preservação do histórico.
- **Histórico e auditoria** por equipamento e global, com usuário, data/hora e detalhes.
- **Relatórios** (15 modelos) com filtros, seleção de colunas, exportação Excel/CSV e impressão/PDF.
- **Etiquetas e QR Code** individuais ou em lote, com pré-visualização e impressão em folha A4.
- **Inventário físico** por sala, com leitura de QR Code, apontamento de faltantes e divergências.
- **Usuários e permissões**, categorias, subcategorias, fabricantes e configurações gerais.
- **Backup** do banco e remoção segura dos dados de demonstração.

## Regras de negócio implementadas

- Código do equipamento gerado automaticamente (formato `PREFIXO-00000`).
- Patrimônio e número de série não podem se repetir.
- Cada equipamento disponível pode ser vinculado a apenas um colaborador por vez.
- Equipamento em manutenção não pode ser emprestado.
- Equipamento descartado não retorna ao estoque automaticamente.
- Devoluções permitem reavaliar a condição física.
- Transferências atualizam a sala/localização do equipamento.
- Exclusão é lógica: o registro e o histórico são preservados.
- Toda movimentação e alteração relevante é registrada com usuário e data/hora.
- Validações no frontend e no backend.

## Perfis de acesso

O sistema tem três perfis de acesso: **Administrador**, **Equipe de TI** e **Consulta**. Em **Perfis e permissões**, o administrador pode ajustar e copiar a matriz de ações dos três perfis. Em **Usuários**, pode adicionar permissões operacionais a uma conta. A API aplica as alterações a partir da próxima requisição; o menu é atualizado ao recarregar a aplicação.

## Cadastro, recuperação de senha e e-mail

- Em **Configurações → E-mail e convites**, informe o servidor SMTP, a porta, STARTTLS ou SSL/TLS, o remetente e a URL que os destinatários usarão para abrir o sistema. Use **Enviar teste** para verificar a entrega.
- A senha SMTP pode ser configurada pela interface ou pela variável `SMTP_PASS`. Credenciais cadastradas na interface são criptografadas com a chave `data/secrets.key` ou com `APP_SECRET`, quando definida. Mantenha a mesma chave para recuperar credenciais após uma restauração.
- Em **Usuários → Convidar usuário**, o convite é o modo padrão. O link é de uso único, com validade padrão de 24 horas. O modo alternativo permite fornecer uma senha temporária por um canal seguro e exige sua troca no primeiro acesso.
- A recuperação está disponível em **Esqueceu sua senha?**. O link expira entre 15 e 30 minutos e a redefinição encerra as sessões anteriores.
- Para testes, selecione **Arquivo local**: as mensagens ficam em `data/mail-outbox`. Esse diretório pode conter links válidos de uso único. Para habilitar **Manter conectado**, publique o sistema em HTTPS. Se houver proxy reverso, configure `TRUST_PROXY` com os endereços ou sub-redes dos proxies confiáveis.

## Estrutura do projeto

```
data/                  Banco SQLite, segredo de sessão e backups
public/
  index.html           Shell da aplicação
  css/app.css          Design system (temas claro/escuro)
  js/app.js            Login, layout, rotas e navegação
  js/api.js            Cliente HTTP
  js/ui.js             Componentes, ícones, modais e utilitários
  js/pages/            Módulos das telas
server/
  index.js             Servidor Express
  schema.sql           Estrutura do banco
  db.js                Conexão, seed e metadados
  services.js          Regras de negócio
  auth.js              Sessões e permissões
  routes/              Endpoints da API
uploads/               Anexos e logotipo
```

## Dados e backup

- Banco: `data/inventario.db`
- Anexos e logo: `uploads/`
- **Configurações → Dados e backup → Baixar backup do banco** exporta o SQLite. Copie separadamente anexos, logotipo e chaves locais necessárias para restaurar a instalação.

## Observações

- O QR Code de cada etiqueta abre a ficha do equipamento pela rota `/#/scan/<código>`.
- A leitura do QR Code pode ser feita pela câmera do celular ou pela tela de inventário físico.
- As imagens de QR Code e os anexos exigem autenticação.
- A impressão de relatórios e etiquetas usa a janela de impressão do navegador; escolha **Salvar como PDF** para gerar o arquivo PDF.

## Compilar o instalador

Em Windows x64, descompacte a distribuição oficial do Node.js 22 para Windows x64 e instale o Inno Setup. No PowerShell, execute da raiz do projeto:

```powershell
.\installer\windows\build.ps1 -NodeDirectory 'C:\ferramentas\node-win-x64' -InnoCompiler 'C:\ferramentas\Inno Setup\ISCC.exe'
```

O executável é gerado em `dist/`. O código-fonte é distribuído sob a [licença ISC](LICENSE).

## Demonstração online

O link será incluído aqui quando houver um ambiente de demonstração disponível.
