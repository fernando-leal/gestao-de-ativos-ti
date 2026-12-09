# Manual do usuário — Gestão de Ativos de TI

Este guia explica como cadastrar, localizar, movimentar, conferir e dar baixa nos equipamentos, além de administrar o acesso ao sistema. As imagens foram capturadas em uma instalação de demonstração. Nomes, valores e quantidades nas imagens são exemplos.

## Sumário

1. [Acesso e navegação](#acesso-e-navegação)
2. [Roteiro rápido de uso](#roteiro-rápido-de-uso)
3. [Dashboard](#dashboard)
4. [Equipamentos](#equipamentos)
5. [Estoque e disponibilidade](#estoque-e-disponibilidade)
6. [Localizações e salas](#localizações-e-salas)
7. [Colaboradores](#colaboradores)
8. [Movimentações](#movimentações)
9. [Manutenções](#manutenções)
10. [Descartes](#descartes)
11. [Inventário físico](#inventário-físico)
12. [Histórico e auditoria](#histórico-e-auditoria)
13. [Relatórios](#relatórios)
14. [Etiquetas e QR Code](#etiquetas-e-qr-code)
15. [Usuários](#usuários)
16. [Perfis e permissões](#perfis-e-permissões)
17. [Categorias e listas](#categorias-e-listas)
18. [Configurações](#configurações)
19. [Solução de problemas](#solução-de-problemas)
20. [Operação técnica](#operação-técnica)

## Acesso e navegação

### Entrar e sair

1. Abra no navegador o endereço informado pela TI. No computador que executa a instalação local, o endereço padrão é [http://localhost:3000](http://localhost:3000).
2. Informe seu e-mail corporativo e sua senha. Use o ícone de olho para mostrar ou ocultar o que digitou.
3. Clique em **Entrar no sistema**. A opção **Manter conectado** aparece quando o sistema é acessado por HTTPS.
4. Para encerrar a sessão, abra o menu do usuário no canto superior direito e clique em **Sair**.

### Primeiro acesso, recuperação e alteração de senha

| Situação | Passo a passo |
| --- | --- |
| Recebi um convite | Abra o link do e-mail, confira o endereço exibido, digite e confirme a nova senha e clique em **Ativar conta e entrar**. O convite vale 24 horas por padrão. Um reenvio invalida o link anterior. |
| Recebi uma senha temporária | Entre com o e-mail e a senha temporária. Na tela obrigatória, informe a senha atual, crie uma nova e confirme. Os módulos são liberados após a troca. |
| Esqueci a senha | Na tela de entrada, clique em **Esqueceu sua senha?**, informe o e-mail e selecione **Enviar instruções**. Abra o link mais recente, crie e confirme a nova senha e entre novamente. O link expira entre 15 e 30 minutos e só pode ser usado uma vez. A confirmação do pedido é genérica; ela não confirma que o e-mail está cadastrado. |
| Quero trocar a senha estando conectado | Abra o menu do usuário e escolha **Alterar senha**. Digite a atual, a nova e a confirmação. Salve. As demais sessões são encerradas. |

A senha nova deve ter **pelo menos 10 caracteres** (ou o mínimo maior definido pela TI), incluindo letra maiúscula, minúscula, número e caractere especial. O indicador de força ajuda a conferir os requisitos. Contas bloqueadas ou inativas precisam da intervenção do administrador para voltar a acessar o sistema.

### Menu, atalhos e Meu perfil

- **Menu lateral:** reúne os módulos por assunto. A lista pode ser rolada para mostrar as opções mais abaixo. As telas e ações disponíveis dependem das permissões da sua conta. **Ajuda e manual**, na parte inferior, abre este guia em uma nova aba.
- **Barra superior:** use a pesquisa global para localizar equipamentos, colaboradores e salas autorizados. `Ctrl + K` posiciona o cursor na pesquisa. **Novo** reúne atalhos de cadastro e operações; o sino abre alertas quando disponíveis. O botão de tema alterna entre claro e escuro.
- **Meu perfil:** no menu do usuário, consulte e-mail, departamento, setor, cargo, perfil, situação, data de criação, último acesso, última alteração de senha e atividade recente. Na seção **Dados pessoais**, edite nome ou telefone e clique em **Salvar alterações**. Perfil, permissões e e-mail corporativo são administrados separadamente.

## Roteiro rápido de uso

| Etapa | Onde fazer | Resultado esperado |
| --- | --- | --- |
| 1. Preparar a estrutura | **Unidades → Departamentos → Salas** | O local físico pode ser selecionado em cadastros e movimentações. |
| 2. Organizar classificações | **Categorias e listas** | O formulário oferece categorias, subcategorias, fabricantes e campos técnicos. |
| 3. Cadastrar responsáveis | **Colaboradores → Novo colaborador** | A pessoa fica disponível para receber equipamentos. |
| 4. Registrar o patrimônio | **Cadastrar equipamento** | O item ganha um código interno e uma ficha. |
| 5. Identificar fisicamente | **Ficha → Imprimir etiqueta** | É gerada uma etiqueta com o código e o QR Code. |
| 6. Entregar ou transferir | **Movimentações → Nova movimentação** | A situação, o responsável e/ou a localização são atualizados, conforme o tipo. |
| 7. Conferir e acompanhar | **Inventário físico**, **Relatórios** e **Histórico** | É possível comparar a situação física com o sistema e consultar as alterações. |

## Dashboard

É a visão inicial do patrimônio. Os cartões resumem total, disponibilidade, itens em uso, armazenados, emprestados, em manutenção, aguardando descarte, descartados e condições físicas. Os gráficos mostram distribuição por categoria, condição, situação e sala, além da disponibilidade por categoria.

1. Clique em um cartão com link para abrir a lista já filtrada.
2. Role a página para consultar alertas, equipamentos recém-cadastrados e movimentações recentes.
3. Use **Cadastrar equipamento**, **Movimentar** ou **Consultar estoque** para iniciar uma operação sem procurar o módulo no menu.

![Dashboard com indicadores, atalhos e gráficos do patrimônio](imagens/dashboard.png)

## Equipamentos

### Todos os equipamentos

1. Abra **Patrimônio → Todos os equipamentos**.
2. Pesquise por nome, código, patrimônio, série ou responsável. Escolha, se necessário, **Categoria**, **Condição**, **Situação** e **Sala / local** nos menus suspensos.
3. Em **Mais filtros**, refine por fabricante, departamento, unidade, responsável, período de cadastro ou outros recortes, como itens sem localização ou parados. Clique em **Filtrar** para aplicar ou **Limpar** para recomeçar.
4. Alterne entre **Tabela** e **Cartões** pelos botões ao lado de **Exportar**. Na tabela, clique no cabeçalho de uma coluna ordenável para alterar a ordem. Use os controles na parte inferior para mudar de página.
5. Clique no código ou no nome para abrir a ficha. Marque caixas de seleção para **Transferir para sala** ou **Gerar etiquetas** em lote. **Exportar** baixa uma planilha conforme o recorte, quando permitido.

![Lista de equipamentos com pesquisa, quatro filtros suspensos e tabela](imagens/equipamentos.png)

### Cadastrar ou editar um equipamento

1. Abra **Cadastrar equipamento** no menu ou **Novo equipamento** na lista. Para corrigir um registro existente, abra sua ficha e clique em **Editar**.
2. Em **Identificação**, preencha **Nome do equipamento** e **Categoria**. Se aplicável, indique subcategoria, fabricante, modelo, número de série, patrimônio da empresa, código adicional, data e valor de aquisição, nota fiscal e fornecedor.
3. Preencha as **Especificações** que aparecem para a categoria, como RAM ou capacidade, e acrescente campos personalizados quando necessário.
4. Indique a **Condição física** e descreva avarias ou observações que ajudem a identificar o estado do item.
5. Em **Situação e responsável**, verifique a situação. **Em uso** e **Emprestado** exigem um colaborador. Para registrar uma entrega, devolução ou transferência de um item que já existe, prefira **Movimentações**, que registra a operação no histórico.
6. Em **Localização**, selecione a sala e complete o armário, a posição e as observações, se necessário.
7. Clique em **Cadastrar equipamento** ou **Salvar alterações**. O **código interno** é gerado pelo sistema no cadastro. Ele é diferente do **patrimônio da empresa**, que você pode informar. Patrimônio e série não podem duplicar registros ativos.

![Formulário de cadastro mostrando a identificação e os dados de aquisição](imagens/cadastro.png)

### Ficha do equipamento

O cabeçalho mostra código, categoria, situação, condição e patrimônio. O painel lateral reúne o QR Code, um resumo e ações rápidas.

| Aba | Para que serve |
| --- | --- |
| **Visão geral** | Conferir identificação, compra, responsável e observações. |
| **Especificações** | Consultar os campos técnicos da categoria e dados adicionais cadastrados. |
| **Localização** | Ver sala, posição e responsável; abrir a ficha da sala ou do colaborador quando disponível. |
| **Documentos** | Consultar fotos, notas fiscais, laudos e outros anexos. Para adicionar, selecione o tipo e os arquivos e clique em **Anexar documentos**. |
| **Manutenções** | Ver ordens ligadas ao item e abrir uma manutenção, conforme a permissão. |
| **Descarte** | Acompanhar solicitações e decisões de baixa. |
| **Movimentações** | Consultar entregas, devoluções, empréstimos e alterações de local. |
| **Histórico** | Ver a linha do tempo do equipamento. |

Use **Movimentar** para registrar uma operação, **Editar** para corrigir dados cadastrais e **Imprimir etiqueta** para preparar a identificação física. No menu **⋯**, **Excluir equipamento** retira o registro das listas normais por exclusão lógica, mantendo o histórico. Quem tiver permissão pode abrir a ficha excluída a partir de um link do histórico e usar **Restaurar equipamento**. Exclusão cadastral e **baixa por descarte** são operações diferentes.

![Ficha de equipamento com abas, resumo e código QR](imagens/ficha.png)

## Estoque e disponibilidade

Os atalhos de **Patrimônio** abrem listas filtradas:

| Tela | O que mostra |
| --- | --- |
| **Disponíveis** | Equipamentos prontos para uso, entrega ou reaproveitamento. |
| **Em uso** | Equipamentos vinculados a colaboradores por entrega. |
| **Armazenados** | Equipamentos disponíveis em salas marcadas como estoque. |
| **Emprestados** | Equipamentos vinculados temporariamente a colaboradores. |

Para localizar um equipamento para entrega, por exemplo, abra **Disponíveis**, selecione categoria e sala, clique em **Filtrar** e abra a ficha. Em **Mais filtros**, o recorte de equipamentos parados usa o número de dias configurado pela administração.

## Localizações e salas

### Unidades, departamentos e salas

1. Em **Localização → Unidades**, clique em **Nova unidade** e preencha nome e descrição, se houver. Uma unidade representa uma matriz, filial ou outro endereço organizacional.
2. Em **Departamentos**, clique em **Novo departamento**, informe o nome e selecione a unidade correspondente quando aplicável.
3. Em **Salas**, clique em **Nova sala**. Informe nome, unidade e departamento, quando houver. Código, setor, andar, responsável e observações ajudam a localizar o espaço.
4. Marque uma sala como **estoque** se ela for usada como almoxarifado ou área de guarda. Essa marcação afeta a visão **Armazenados** e o destaque no mapa. Use o ícone de edição para atualizar um local existente.

### Mapa do estoque e ficha da sala

O **Mapa do estoque** agrupa as salas por unidade. Os cartões indicam quantidades e usam cores para distinguir situações. Clique em uma sala para abrir sua ficha, ver equipamentos, valores e dados do local. Dependendo da permissão, a ficha permite imprimir a lista, gerar etiquetas, iniciar inventário ou cadastrar um item já apontando para a sala.

Para transferir vários itens: abra a ficha da sala de origem, marque os equipamentos, clique em **Transferir itens**, escolha outra sala e confirme em **Transferir**. Revise o resultado e verifique os itens que não puderam ser movidos. A transferência registra a movimentação e atualiza a localização.

![Mapa do estoque com salas agrupadas por unidade e legenda de situações](imagens/mapa.png)

## Colaboradores

**Colaborador** é a pessoa que recebe ou guarda bens. **Usuário** é uma conta que entra no sistema. Criar um colaborador não cria um acesso.

1. Em **Pessoas → Colaboradores**, clique em **Novo colaborador**. Informe o nome e, quando aplicável, matrícula, e-mail, cargo, departamento, unidade, sala e contato. Clique em **Salvar colaborador**.
2. Na lista, pesquise por nome, matrícula, e-mail ou cargo. Use os filtros de departamento e atividade.
3. Para ver quem possui itens vinculados, use **Com equipamentos**. Na ficha, revise **Equipamentos sob responsabilidade** e **Histórico de movimentações**.
4. Para vincular um item disponível a partir da ficha, clique em **Entregar equipamento**, escolha o item e confirme em **Registrar entrega**. A operação também fica registrada em **Movimentações**.
5. Conforme o perfil, use **Imprimir ficha** para a relação daquele colaborador ou **Exportar** para a planilha da lista.
6. Use **Editar** para atualizar dados ou marcar o colaborador como inativo. A ação **Excluir** é lógica e preserva o histórico; antes de excluir, registre a devolução de todos os equipamentos que ainda estiverem vinculados.

## Movimentações

Esta tela registra **quem recebeu, devolveu ou transferiu um equipamento**, quando e para onde. A lista permite localizar movimentações por equipamento, tipo e período; abra o detalhe para conferir origem, destino, situação e observações.

1. Abra **Operações → Movimentações → Nova movimentação**, ou **Movimentar** na ficha do equipamento.
2. Pesquise e selecione o equipamento. Selecione o **Tipo de movimentação**.
3. Preencha colaborador, local de destino, condição e observações conforme os campos apresentados.
4. Clique em **Registrar movimentação**. Abra a ficha e confirme a nova situação e o destino.

| Tipo | Quando usar |
| --- | --- |
| **Entrada** | Dar entrada no estoque em uma sala. Não substitui a devolução de um bem vinculado nem o retorno de manutenção. |
| **Entrega** | Vincular um item disponível a um colaborador. A situação fica **Em uso**. |
| **Devolução** | Retirar o vínculo e devolver o bem para a sala selecionada. Aproveite para registrar a condição física observada. |
| **Empréstimo / Devolução de empréstimo** | Registrar a posse temporária e a respectiva devolução. |
| **Transferência entre salas ou departamentos** | Mudar o local físico do equipamento. Indique a sala de destino. |
| **Envio ou retorno de manutenção / Encaminhamento para descarte** | Registrar a operação patrimonial. Para registrar diagnóstico, custos, reparo, justificativa ou decisão, use **Manutenções** e **Descartes**. Ordens de manutenção abertas devem ser concluídas no módulo próprio. |

![Janela de movimentação com equipamento, tipo, colaborador e observações](imagens/movimentacao.png)

## Manutenções

A lista mostra ordens de serviço, defeito, situação, datas, custos e responsável técnico. Use os cartões e filtros para acompanhar serviços abertos, em análise, aguardando aprovação ou peças, concluídos e sem reparo.

1. Clique em **Abrir manutenção** e selecione o equipamento.
2. Informe o tipo e descreva o defeito. Complete a data, o técnico ou fornecedor, o custo estimado e o local, quando aplicável. Confirme a abertura. O item fica **Em manutenção** e indisponível para entrega ou empréstimo.
3. Abra a ordem pelo ícone de visualização. Use **Editar** para atualizar situação, diagnóstico e demais dados enquanto o serviço avança.
4. Clique em **Concluir** ou **Concluir manutenção**. Escolha o resultado e registre data, custo final, condição e diagnóstico ou solução. Se reparado, indique o local de retorno; o item pode voltar ao estoque. Se ficar disponível e precisar retornar a um colaborador, registre a entrega correspondente.
5. Para um bem **Sem possibilidade de reparo**, conclua com esse resultado. A situação fica **Aguardando descarte**. Em seguida, abra o processo no módulo **Descartes** para registrar a solicitação e a decisão.

![Lista de manutenções com indicadores, filtros, situações e ações de conclusão](imagens/manutencoes.png)

## Descartes

O controle de descarte separa a **solicitação** da **decisão de baixa**. Use os filtros para acompanhar pendentes, aprovados ou rejeitados.

1. Confirme que o equipamento foi devolvido e não possui manutenção aberta. Abra **Operações → Descartes → Solicitar descarte**.
2. Selecione o equipamento e informe o motivo. Complete condição, avaliação técnica, responsável, data, destino previsto e observações quando aplicável.
3. Clique em **Registrar solicitação**. A solicitação fica **Pendente** e o equipamento fica **Aguardando descarte**.
4. A pessoa autorizada abre o detalhe e escolhe **Aprovar descarte** ou **Rejeitar**. Para aprovar, informe o destino. Para rejeitar, registre a justificativa.
5. Quando aprovado, o item fica **Descartado**, com ficha e histórico preservados. Uma rejeição devolve ao estado **Disponível** um equipamento que aguardava descarte. Uma solicitação pode ser editada enquanto estiver pendente.

![Controle de descarte exibindo solicitações pendentes, aprovadas e ações de decisão](imagens/descartes.png)

## Inventário físico

O **Inventário físico** confronta o que o sistema espera encontrar em uma sala com o que foi efetivamente conferido.

1. Abra **Operações → Inventário físico** e clique em **Iniciar inventário**. Informe um nome identificável, selecione uma sala e clique em **Iniciar conferência**.
2. No campo **Escanear equipamento**, use um leitor compatível com entrada de teclado. Também pode digitar o código interno, patrimônio, número de série ou código adicional, ou colar o endereço contido no QR Code. Pressione `Enter` ou clique em **Conferir**. A câmera do celular que abre o endereço do QR **consulta a ficha**; para contabilizar o item, registre a leitura **na sessão de inventário**.
3. Revise as abas:
   - **Faltantes:** itens esperados que ainda não foram lidos.
   - **Conferidos:** leituras registradas na sessão.
   - **Divergências:** itens lidos que estão cadastrados em outra sala ou sem localização.
   - **Todos os esperados:** relação utilizada na conferência da sala.
4. Se o leitor repetir a mesma etiqueta, a segunda leitura não é contada. Uma divergência não muda automaticamente a localização cadastral. Confirme a situação física e, se necessário, registre a correção em **Movimentações**.
5. Revise faltantes e divergências, clique em **Encerrar inventário** e confirme. O resultado dos novos inventários encerrados fica preservado e não aceita novas leituras. Use **Imprimir** para gerar uma cópia ou salvar em PDF. A lista do módulo permite reabrir a **consulta** de uma sessão encerrada.

![Sessão de inventário com progresso, campo de leitura e abas de conferência](imagens/inventario.png)

## Histórico e auditoria

### Histórico do patrimônio

Use **Controle → Histórico** para responder «o que aconteceu com este equipamento?». Pesquise por nome, código, título ou descrição. Selecione o tipo de evento e as datas e clique em **Filtrar**. Abra o item para consultar sua ficha. Para acompanhar apenas um bem, use a aba **Histórico** da própria ficha.

### Auditoria do sistema

Use **Controle → Auditoria**, quando autorizado, para investigar acessos e alterações administrativas. Pesquise por usuário, ação, entidade ou detalhe; filtre por tipo, entidade e período. A tabela mostra **data e hora**, **usuário**, **ação**, **resultado**, **entidade**, **detalhes** e **IP**. Entre os eventos registrados estão login, encerramento de sessão, convite, troca de senha, mudanças de permissão, bloqueio de conta, movimentações e backup. Registros antigos podem não ter resultado preenchido.

## Relatórios

1. Abra **Relatórios → Relatórios gerais** e escolha um modelo no painel lateral.
2. Informe os filtros disponíveis para esse modelo e clique em **Aplicar**. Confira o número de registros, os totais e a data de geração.
3. Em **Colunas exibidas**, marque os campos necessários. Use **Todas** ou **Nenhuma** para facilitar a seleção.
4. Clique em **Excel** para baixar `.xlsx`, em **CSV** para baixar texto tabular ou em **Imprimir / PDF**. Na janela de impressão, escolha sua impressora ou **Salvar como PDF**.

![Relatório de inventário com modelos, filtros, seleção de colunas e opções de saída](imagens/relatorios.png)

Os **15 modelos** estão organizados por finalidade:

| Objetivo | Modelos |
| --- | --- |
| Consultar o patrimônio | Inventário completo de equipamentos; Equipamentos cadastrados no período. |
| Planejar disponibilidade e guarda | Equipamentos disponíveis; Equipamentos em utilização; Equipamentos armazenados por sala; Equipamentos sem localização. |
| Distribuir e conciliar | Equipamentos por colaborador; Equipamentos por categoria; Equipamentos por sala. |
| Tratar pendências | Equipamentos em manutenção; Equipamentos aguardando descarte; Equipamentos em condições ruins. |
| Acompanhar operações ao longo do tempo | Histórico de movimentações; Histórico de manutenção; Histórico de descartes. |

O relatório de inventário lista registros do patrimônio. A comparação física por sessão, incluindo faltantes e divergências, é consultada e impressa no **Inventário físico**.

## Etiquetas e QR Code

1. Abra **Relatórios → Etiquetas e QR Code**. Também é possível começar pela ficha do equipamento, pela seleção em lote ou pelas etiquetas de uma sala.
2. Pesquise por equipamento ou filtre por sala. Marque os itens desejados; **Selecionar página** seleciona os itens listados.
3. Em **Formato da etiqueta**, escolha **Pequena (50 × 30 mm)**, **Média (70 × 40 mm)** ou **Grande (95 × 50 mm)**.
4. Em **Conteúdo**, escolha se a etiqueta deve incluir logotipo, patrimônio, série e categoria. O código interno e o QR Code identificam o bem. Role até **Pré-visualização** para revisar.
5. Volte ao topo e clique em **Imprimir etiquetas**. Na janela do navegador, confira a escala e o papel. Faça uma impressão de prova antes de imprimir um lote.
6. Para consultar um bem, escaneie a etiqueta com a câmera do celular e abra o link. A ficha exige login e permissão. Se as etiquetas forem lidas em outros dispositivos, gere os QR Codes acessando o sistema pelo endereço que esses dispositivos conseguem abrir. Uma etiqueta gerada a partir de `localhost` aponta para o próprio dispositivo que lê o código.

![Seleção do tamanho, opções de conteúdo e pré-visualização de etiquetas com QR Code](imagens/etiquetas.png)

## Usuários

A tela **Administração → Usuários** reúne contas de acesso, perfil, situação, data de cadastro e último acesso. Pesquise por nome, e-mail, setor ou cargo. Também é possível filtrar por departamento, perfil, situação e período de cadastro.

![Lista de usuários com indicadores, filtros e botão para enviar convites](imagens/usuarios.png)

### Criar uma conta

1. Clique em **Convidar usuário** e informe o nome, e-mail corporativo e perfil. Complete departamento, setor, cargo e telefone conforme necessário. O mesmo e-mail não pode ser cadastrado duas vezes.
2. Em **Primeiro acesso**, mantenha **Convite por e-mail**. Se houver uma necessidade específica, abra **Permissões adicionais para este usuário** e conceda apenas a operação necessária.
3. Clique em **Criar e enviar convite**. A conta fica **Aguardando ativação** até que o destinatário use o link e defina sua senha. Se o envio falhar, confira **Configurações → E-mail e convites** e depois reenvie.
4. Como alternativa, escolha **Senha temporária**, indique e confirme a senha inicial e crie a conta. Entregue a senha por um canal seguro. A pessoa deverá trocá-la no primeiro login.

### Administrar uma conta existente

Abra o menu **⋯** na linha da conta. As ações aparecem conforme a situação e sua autorização:

| Ação | Uso |
| --- | --- |
| **Ver permissões** | Conferir as permissões da conta. |
| **Histórico de atividade** | Consultar eventos associados ao usuário. |
| **Editar usuário** | Atualizar dados cadastrais, perfil, situação ou permissões adicionais, quando permitido. |
| **Reenviar convite** | Gerar um novo link para uma conta que aguarda ativação. O anterior deixa de valer. |
| **Solicitar redefinição de senha** | Enviar à conta ativa um link para definir uma nova senha. |
| **Bloquear / Reativar conta** | Suspender o acesso ou restaurá-lo para uma conta elegível. O bloqueio encerra o acesso da sessão. |
| **Desativar conta** | Tornar a conta inativa, preservando registros e possibilitando reativação. |
| **Excluir usuário** | Remover permanentemente a conta e seus convites, mediante confirmação. A auditoria é mantida. A exclusão não é oferecida para a própria conta nem para contas vinculadas a registros patrimoniais; estas podem ser desativadas. |

## Perfis e permissões

Os três perfis de acesso são **Administrador**, **Equipe de TI** e **Consulta**. O perfil efetivo determina o que aparece no menu e o que pode ser executado. Confira a matriz vigente antes de atribuir um perfil; a administração pode personalizá-la.

1. Abra **Administração → Perfis e permissões** e selecione um dos três perfis.
2. Revise as linhas por módulo e as colunas **Visualizar**, **Cadastrar**, **Editar**, **Excluir**, **Aprovar**, **Exportar** e **Imprimir**. Conceda **Visualizar** para que o módulo apareça no menu e marque as ações necessárias.
3. Use **Copiar** ou **Marcar tudo / Desmarcar tudo** se fizer sentido para a função. Revise antes de clicar em **Salvar permissões**. As mudanças são aplicadas pelo servidor e o menu reflete o novo acesso ao recarregar o sistema.
4. Em **Usuários**, atribua o perfil e confira **Ver permissões**. Proteções administrativas são preservadas no perfil Administrador.

![Exemplo da matriz de permissões, com módulos nas linhas e ações nas colunas](imagens/perfis.png)

A imagem é de uma versão anterior. A lista atual contém apenas os três perfis de acesso.

## Categorias e listas

Essa tela define a classificação do equipamento e os campos técnicos que aparecem ao cadastrá-lo.

1. Abra **Administração → Categorias e listas → Nova categoria**. Informe nome, ícone e ordem de exibição.
2. Em **Campos técnicos personalizados**, clique em **Adicionar campo**. Informe uma chave e um rótulo e escolha o tipo: texto, número, seleção ou texto longo. Para seleção, informe as opções separadas por vírgula.
3. Clique em **Salvar categoria**. Em **Subcategorias**, clique em **Adicionar** dentro da categoria desejada e informe o nome.
4. Em **Fabricantes**, clique em **Novo fabricante**, digite o nome e salve. Use os ícones de edição ou remoção para manutenção do cadastro. Uma classificação em uso pode ser desativada ou ter a remoção impedida para preservar os vínculos existentes.

**Exemplo:** crie a categoria **Notebook**, a subcategoria **Corporativo**, o fabricante **Lenovo** e os campos técnicos **Memória RAM** e **Armazenamento**. Ao cadastrar um notebook, essas opções e campos ficam disponíveis no formulário.

## Configurações

Abra **Administração → Configurações**. A tela divide as opções em seis abas.

![Configurações com as seis abas e os campos de identidade e regras](imagens/configuracoes.png)

| Aba | Como usar |
| --- | --- |
| **Geral e identidade** | Defina nome e subtítulo da empresa. Use **Enviar logotipo** para trocar a marca. Ajuste o prefixo dos novos códigos e o número de dias usado no alerta de itens parados. Clique em **Salvar configurações**. |
| **Rótulos e status** | Personalize os textos apresentados para situações dos bens, condições físicas, tipos de movimentação e situações de manutenção. Clique em **Salvar rótulos**. Isso muda os nomes exibidos, não a regra de negócio. |
| **Listas auxiliares** | Adicione ou remova sugestões de motivos de descarte e tipos de manutenção. Clique em **Salvar listas**. |
| **E-mail e convites** | Configure transporte, servidor, remetente, URL e validade de links e acompanhe os últimos envios. Veja o procedimento abaixo. |
| **Segurança** | Ajuste o tamanho mínimo de senha, o máximo de tentativas e os minutos de bloqueio temporário. Clique em **Salvar segurança**. A aba também mostra as regras de sessão e tokens. |
| **Dados e backup** | Veja informações da base, baixe uma cópia do SQLite e verifique os dados de demonstração. **Remover dados de demonstração** é uma operação administrativa: revise a contagem e faça o backup antes de confirmar. |

### Configurar e testar e-mail

1. Em **E-mail e convites**, selecione **SMTP (produção)**. Preencha host, porta e segurança conforme o provedor. A porta 465 normalmente usa **SSL/TLS**; a porta 587, **STARTTLS**.
2. Informe **Usuário SMTP**, **Senha / credencial de aplicativo**, e-mail e nome do remetente. Se já houver credencial cadastrada, deixar o campo de senha em branco preserva a atual. Informe **Responder para** se precisar direcionar respostas para outro endereço.
3. Preencha a **URL pública do sistema** com o endereço que os destinatários realmente usam. Ajuste contato de suporte e validade de convite e recuperação. Clique em **Salvar configurações de e-mail**.
4. Digite um destinatário conhecido em **Teste de envio** e clique em **Enviar teste**. Confira a caixa de entrada e o histórico **Últimos envios**, que distingue envio, falha e modo local.
5. Em uma instalação de testes, **Arquivo local** grava as mensagens em `data/mail-outbox` em vez de entregá-las. Esse modo permite revisar os modelos de convite, ativação e recuperação sem disparar mensagens.

### Fazer backup

1. Em **Dados e backup**, clique em **Baixar backup do banco**. Guarde o arquivo `.db` com a data e a identificação da instalação.
2. O download contém o SQLite. Os arquivos físicos de anexos e logotipo estão em `uploads/` e precisam ser copiados separadamente pelo responsável pelo servidor.
3. Para uma restauração que também preserve a configuração de e-mail, mantenha a chave de criptografia usada pela instalação (`data/secrets.key` ou `APP_SECRET`) junto do processo de backup, com acesso restrito. A restauração é feita pela TI, fora da interface.

## Solução de problemas

| O que aconteceu | O que conferir |
| --- | --- |
| Um menu, botão ou ação não aparece | Verifique **Meu perfil** e confirme a permissão com o administrador. Depois de uma mudança de perfil, recarregue a página. |
| Não consigo abrir um convite ou redefinir a senha | Use o e-mail mais recente. Links anteriores podem ter expirado ou sido invalidados por outro envio. Se a conta estiver bloqueada ou inativa, procure a administração. |
| O e-mail não chegou | Confira o destinatário, spam e **Últimos envios** em **E-mail e convites**. Verifique se o modo está em **SMTP**, e não **Arquivo local**. |
| O link ou a etiqueta só abre no computador do servidor | Confira se aponta para `localhost`. Para e-mails, revise a URL configurada; para etiquetas, acesse pelo endereço da rede antes de gerar e imprimir novamente. |
| O cadastro dá erro de série ou patrimônio | Pesquise esse identificador em **Todos os equipamentos** para localizar o registro existente. Corrija a identificação antes de salvar ou restaurar. |
| Um item não pode ser entregue, movido ou descartado | Confira a situação na ficha. Uma ordem aberta deve ser concluída no módulo **Manutenções**; para descarte, devolva antes um bem vinculado a alguém e trate solicitações já pendentes. |
| Um item aparece em Divergências no inventário | Confira a etiqueta e a sala atual no cadastro. A leitura não altera a localização automaticamente. |
| A impressão não abriu | Permita a janela de impressão para o endereço do sistema. Verifique se há itens/colunas selecionados e se o perfil permite imprimir. |
| Preciso retirar o acesso, mas não é possível excluir o usuário | Use **Desativar conta** se houver vínculos com registros patrimoniais. |

## Operação técnica

Com o instalador para Windows, abra **Gestão de Ativos de TI** no menu Iniciar. No primeiro uso, crie a conta de administrador no terminal. A aplicação usa a porta `3040` e guarda os dados e anexos em `%LOCALAPPDATA%\GestaoDeAtivosTI`.

Para executar a partir do código-fonte, use **Node.js 22 LTS**. No diretório do projeto, execute `npm ci` e `npm run setup` na primeira instalação e `npm start` para iniciar. A porta padrão é `3000`. O banco fica em `data/inventario.db`, com anexos e logotipo em `uploads/`.

Para validação técnica, `npm test` executa testes em uma base descartável e não altera o inventário em uso. Instruções adicionais de execução, configuração e estrutura do projeto estão no [README](../README.md).
