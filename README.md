# 📦 Caixinhas (ThoughtsBoxes) — Mente Organizada, Árvore Infinita & Finanças

Aplicação web responsiva para **computador, tablet e celular** feita para resolver a mistura de ideias, contas e compromissos do dia a dia. Com ela você separa cada assunto em **caixinhas bonitas e independentes**, cria **sub-caixinhas infinitas** em formato de árvore ou mapa mental, faz **cálculos e tabelas inteligentes** dentro das notas e simula **o que realmente cabe no seu bolso** antes de assumir um gasto.

---

## ✨ Principais Recursos

- **📦 Caixinhas Visuais com Sub-caixinhas Infinitas:** organize temas como *Veículos*, *Casa*, *Hobbies*, *Investimentos* e *Estudos* com 24 ícones e 8 paletas de cores, aninhando níveis ilimitados (ex.: `Veículos › Carro › Revisões & Histórico`).
- **🌿 Mapa Mental Interativo:** visualize a árvore completa ou foque apenas nos ramos de uma caixinha específica, com zoom, navegação por clique e criação de sub-caixinhas direto no mapa.
- **🧩 4 Tipos de Blocos dentro de cada Caixinha:** Texto/Nota, Bloco de Cálculo com variáveis, Tabela Inteligente com fórmulas (`fx`) e Checklist com barra de progresso.
- **🧮 Motor de Cálculos & Calculadora Flutuante:** aceita padrão brasileiro (`1.250,50`), porcentagens (`10%`), variáveis nomeadas e funções financeiras (`parcela`, `juros`, `desconto`, `soma`, `media`), com envio direto do resultado para Finanças.
- **💰 Controle Financeiro & Simulador *"Posso ou Não Fazer?"*:** histórico de entradas e saídas, dívidas futuras certas (ex.: aluguel) e simulador liga/desliga para testar desejos e imprevistos (ex.: conserto do carro, compra parcelada) antes de decidir.
- **☁️ Sincronização na Nuvem (*Offline-First*) com Supabase:** funciona localmente no navegador (`localStorage`) mesmo sem internet e sincroniza automaticamente entre dispositivos via **PostgreSQL + Auth + Realtime**.

---

## 🧭 Como Usar Tudo no App

### 1. Navegação (PC, Tablet e Celular)
- **Computador:** a árvore completa de caixinhas fica fixa na barra lateral esquerda; a barra superior exibe o caminho (*breadcrumbs*), o **Saldo Livre Real**, o status da **Nuvem**, a **Calculadora** e o botão **+ Nova Caixinha**.
- **Tablet e Celular:** abra a árvore pelo menu lateral (ícone ☰ ou botão **Caixinhas** na barra inferior do celular). No celular, a barra inferior dá acesso rápido a **Início**, **Caixinhas**, **Mapa**, **Finanças** e **Calcular**.
- **Atalho de teclado:** pressione `Esc` para fechar janelas modais, a calculadora flutuante ou o menu lateral.

---

### 2. Criando e Organizando Caixinhas (Árvore Infinita)
1. Clique em **+ Nova** (na barra lateral) ou **+ Nova Caixinha** (no topo).
2. Escolha **Nome**, **Pasta Pai** (deixe em *Raiz* para caixinha principal ou selecione outra caixinha para criar uma sub-caixinha), **Descrição**, **Ícone** e **Cor**.
3. Para criar sub-caixinhas ainda mais rápido:
   - Passe o mouse sobre qualquer caixinha na árvore lateral e clique no **`+`**; ou
   - Dentro de uma caixinha aberta, clique em **+ Sub-caixinha**; ou
   - No **Mapa Mental**, clique no **`+`** em qualquer nó da árvore.
4. Use o campo **Buscar caixinha ou nota...** no topo da barra lateral para localizar qualquer caixinha, descrição ou anotação instantaneamente.

---

### 3. Usando o Mapa Mental (`🌿 Mapa Mental`)
- No menu lateral, clique em **🌿 Mapa Mental** para ver toda a sua árvore conectada.
- Dentro de uma caixinha específica, clique em **🌿 Árvore daqui** para visualizar apenas os subníveis dela.
- Use **`−`** e **`+`** na barra do mapa para ajustar o zoom, clique em qualquer card para abrir a caixinha ou clique no **`+`** dentro do card para adicionar um novo ramo.

---

### 4. Trabalhando com Blocos dentro das Caixinhas

Dentro de qualquer caixinha, a barra **ADICIONAR BLOCO** permite combinar quantos blocos quiser (e reordená-los com `↑` e `↓` ou renomear o título clicando nele):

#### 📝 Texto / Nota
Espaço livre para ideias, links, lembretes ou resumos. Tudo é salvo automaticamente conforme você digita.

#### 🧮 Bloco de Cálculo (Estilo Bloco de Notas Calculadora)
Ideal para não se perder em contas com várias etapas:
- Digite expressões simples (`1800 + 250`) ou nomeie valores usando `=` (`Combustível = 420`).
- Nomes definidos em linhas anteriores podem ser reutilizados nas linhas de baixo (inclusive com acentos e espaços):
  ```text
  Combustível = 420
  Seguro = 210
  Custo mensal = Combustível + Seguro
  Custo anual = Custo mensal * 12
  ```
- Pressione `Enter` dentro de uma linha para criar outra logo abaixo.
- Clique no ícone **💰** ao lado de qualquer resultado calculado para enviar aquele valor direto para o **Histórico**, **Dívidas Certas** ou **Simulador**.

#### 📊 Tabela Inteligente
- Crie linhas (**+ Linha**) e colunas (**+ Coluna**).
- Clique no título de qualquer coluna para configurar seu tipo:
  - **Texto livre (`abc`)**
  - **Número (`#`)** — soma automaticamente no rodapé
  - **Dinheiro R$ (`R$`)** — soma automaticamente no rodapé em reais
  - **Fórmula automática (`fx`)** — calcula linha a linha e soma no rodapé. Nas fórmulas, referencie outras colunas por posição (`col1`, `col2`, `col3`...) ou pelo nome da coluna (ex.: `col2 * col3` ou `Qtd * Valor`).

#### ✅ Checklist
- Adicione tarefas com **+ Novo item**, marque/desmarque caixas de seleção e acompanhe o progresso (`X/Y concluído(s)`).

---

### 5. Calculadora Rápida & Funções Matemáticas

Clique em **🧮 Calculadora** no topo (ou **Calcular** no celular) para abrir a calculadora flutuante em qualquer tela:
- Aceita digitação livre pelo teclado, o teclado numérico na tela, histórico das últimas 20 contas, **Copiar valor** e **Enviar p/ Finanças**.
- **Notação aceita** (tanto na calculadora quanto nos blocos de cálculo e campos de valor financeiro):
  - Números no padrão brasileiro (`1.250,50` ou `1250.50`)
  - Operadores: `+`, `-`, `*`, `/`, `^` (potência), `%` (porcentagem, ex.: `1500 * 15%`), parênteses `(...)`
  - **Funções disponíveis** *(separe múltiplos argumentos com `;` ou `, ` com espaço)*:
    - `soma(a, b, ...)` ou `sum(...)` — soma vários valores
    - `media(a, b, ...)` ou `avg(...)` — média aritmética
    - `min(a, b, ...)` / `max(a, b, ...)` — menor e maior valor
    - `parcela(valor, n)` ou `parcela(valor, n, taxaMensalPct)` — calcula parcela simples ou tabela Price com juros mensais
    - `juros(valor, taxaMensalPct, meses)` — juros compostos
    - `desconto(valor, pct)` / `acrescimo(valor, pct)` — aplica desconto ou acréscimo percentual
    - `arred(valor, casas)` — arredondamento decimal
    - `abs(x)` e `raiz(x)` / `sqrt(x)` — valor absoluto e raiz quadrada

---

### 6. Módulo Financeiro & Simulador *"Posso ou Não Fazer?"*

Acesse pelo menu **💰 Finanças & Simulador** ou clicando no indicador **Livre: R$ ...** no topo da tela.

#### Os 4 Indicadores Principais
1. **Saldo Atual (Histórico):** `Entradas − Saídas` já registradas.
2. **Dívidas Futuras Certas:** soma das contas certas ainda não pagas (ex.: aluguel, seguro, internet).
3. **Saldo Livre Real:** `Saldo Atual − Dívidas Futuras Certas` (o dinheiro que realmente sobra após garantir suas obrigações).
4. **Saldo Após Simulação:** quanto sobra depois de descontar os itens marcados no simulador **Posso ou Não Fazer?**, acompanhado do painel de veredito:
   - **✅ Cabe no seu orçamento!** (folga confortável)
   - **⚠️ Passa raspando!** (folga positiva abaixo de R$ 250,00)
   - **🚨 Cuidado: não fecha a conta!** (saldo simulado negativo)

#### Como usar cada seção
- **🤔 Posso ou Não Fazer? (Simulador):** cadastre desejos ou gastos opcionais (com valor total, número de parcelas, prioridade *Alta/Média/Baixa* e caixinha vinculada).
  - Ligue/desligue a chave **Simular** para testar combinações diferentes sem compromisso.
  - Alterne entre **Simular por: Parcela do mês** ou **Valor total** para enxergar tanto o impacto mensal quanto o compromisso total.
  - Quando decidir fazer, clique em **Aprovar** para transformar o plano em uma **Dívida Futura Certa**.
- **📌 Dívidas Futuras Certas:** cadastre compromissos garantidos com data de vencimento e frequência (*Mensal*, *Parcelada* ou *Única*). Ao clicar em **Pagar**, a conta é marcada como paga e uma saída correspondente é lançada automaticamente no histórico.
- **📜 Histórico de Entradas e Saídas:** registre receitas e despesas (inclusive digitando contas no campo de valor, como `120 + 80`) e filtre por tipo (*Todas*, *Só Entradas*, *Só Saídas*) ou por caixinha (incluindo sub-caixinhas).
- **Finanças dentro de cada Caixinha:** ao abrir qualquer caixinha (ex.: *Veículos › Carro*), o rodapé mostra os totais e lançamentos vinculados a ela e às suas sub-caixinhas, com atalhos para lançar direto dali.

---

### 7. Nuvem (Supabase), Tema e Backup

- **☁️ Botão de Nuvem (canto superior direito):**
  - **Entrar / Criar Conta / Link Mágico:** ao entrar pela primeira vez com uma conta nova no Supabase, suas caixinhas e registros locais são enviados automaticamente para o PostgreSQL.
  - **Sincronização Realtime:** alterações feitas no PC, tablet ou celular propagam automaticamente em tempo real via `postgres_changes`. Se estiver sem internet, tudo continua salvo no navegador e envia assim que reconectar.
  - **🔍 Testar conexão e leitura no banco:** dentro do modal da conta conectada, valida a leitura direta na tabela `boxes` e exibe o estado do Realtime.
  - **⚙️ Configurar URL e Publishable Key:** caso queira apontar para outro projeto Supabase direto pelo navegador.
- **🌙 / ☀️ Tema Claro e Escuro:** botão no rodapé da barra lateral.
- **💾 Backup:** permite baixar todos os dados em `.json`, restaurar de um `.json`, restaurar os exemplos iniciais ou apagar tudo para começar em branco.

---

## 🧱 Arquitetura Técnica e Banco de Dados

### Estrutura do Projeto
```text
ThoughtsBoxes/
├── index.html                        # Estrutura semântica e responsiva
├── styles.css                        # Design system, temas claro/escuro, responsivo e mapa mental
├── iniciar_servidor.bat              # Atalho Windows para servidor Python local (porta 8080)
├── .nojekyll                         # Desativa processamento Jekyll no GitHub Pages
├── .mcp.json                         # Conector MCP do Supabase para ambientes compatíveis
├── .github/workflows/deploy-pages.yml# Deploy automático no GitHub Pages
├── js/
│   ├── config.js                     # URL pública e Publishable Key do projeto Supabase
│   ├── calc.js                       # Parser/avaliador matemático seguro (sem eval) e formatação BRL
│   ├── store.js                      # Estado central, árvore infinita, UUID v4 e persistência local
│   ├── cloud.js                      # Integração Supabase (Auth, upsert topológico e Realtime)
│   ├── mindmap.js                    # Motor de layout hierárquico e conectores SVG do mapa mental
│   └── ui.js                         # Interface reativa, blocos editáveis, finanças e modais
└── supabase/
    ├── config.toml                   # Configurações de Auth e Realtime do projeto
    ├── schema.sql                    # DDL completo (tabelas, índices, triggers, RLS, views e Realtime)
    └── migrations/
        └── 20261217120000_init_caixinhas_auth_realtime.sql
```

### Modelagem PostgreSQL (`supabase/schema.sql`)
- **`boxes`**: árvore infinita via auto-relacionamento (`parent_id -> boxes.id` com `ON DELETE CASCADE`).
- **`box_blocks`**: modelo híbrido relacional + `JSONB` (com índice **GIN**) para texto, cálculo, tabela e checklist.
- **`fixed_debts`**: dívidas futuras certas.
- **`transactions`**: histórico de entradas e saídas ligado às caixinhas e opcionalmente à dívida paga (`source_debt_id`).
- **`optional_plans`**: planos opcionais do simulador.
- **`user_preferences`**: preferências de tema e modo de simulação.
- **Views analíticas (`WITH (security_invoker = true)`)**:
  - `public.v_box_tree` com **`WITH RECURSIVE`** (calcula profundidade e caminho completo da árvore).
  - `public.v_finance_summary` (consolidação financeira por usuário no banco).
- **Segurança**: `GRANT` explícito apenas para `authenticated` (sem exposição ao papel `anon`) e políticas **RLS** (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) com `(select auth.uid()) = user_id`.

---

## 🚀 Como Rodar e Publicar

### Rodar localmente no computador (e testar no celular/tablet pelo Wi-Fi)
- **Mais rápido no PC:** dê um duplo clique em `index.html` (funciona offline sem Node.js).
- **Para testar com Auth/Realtime e abrir no celular na mesma rede Wi-Fi:** execute `iniciar_servidor.bat` (requer Python 3) e acesse `http://127.0.0.1:8080` no PC ou `http://<SEU-IP>:8080` no celular/tablet.

### Publicar grátis no GitHub Pages + Supabase
1. **No Supabase:** abra **SQL Editor → New query**, execute todo o conteúdo de `supabase/schema.sql` e confira que **Auth (Email)** está ativo em **Authentication → Providers**.
2. **No GitHub:** crie um repositório e suba os arquivos do projeto (ou configure `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` em **Settings → Secrets and variables → Actions → Variables** se quiser injeção automática via `.github/workflows/deploy-pages.yml`).
3. **Ativar GitHub Pages:** em **Settings → Pages → Source**, escolha **GitHub Actions** (ou **Deploy from a branch** → `main` → `/ (root)` usando os dados públicos já presentes em `js/config.js`).
4. **Liberar redirecionamento de Auth:** no painel do Supabase, em **Authentication → URL Configuration**, adicione a URL final do seu GitHub Pages (ex.: `https://SEU-USUARIO.github.io/SEU-REPO/`) em **Site URL** e **Redirect URLs**.

> O mesmo pacote estático também pode ser publicado diretamente no **Cloudflare Pages** ou **Netlify** sem nenhuma etapa de build.
