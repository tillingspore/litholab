# LithoLab — gerador de litofanias 3D

Projeto pessoal feito por diversão para gerar litofanias 3D direto no navegador — **100% local**, sem servidor, conta, API externa ou dependências. Converte imagens JPG/PNG/WebP em um sólido STL binário em milímetros, pronto para abrir no fatiador.

**Stack:** JavaScript puro · HTML5 / CSS3 · WebGL2 · Web Workers · BVH Ray-Casting (Möller–Trumbore) · STL binário · Node.js test runner (80 testes)

## Arquitetura

```mermaid
flowchart LR
    IMG["Imagens (JPG, PNG, WebP)"] --> UI["Estúdio Web (index.html, app.js, styles.css)"]
    UI --> CORE["Regras e Autoajuste (studio-core.js)"]
    CORE --> W["Web Worker Local (mesh.js)"]
    W --> STL["STL Binário em mm (Sólidos e Acessórios)"]
    W --> LT["Ray-Casting BVH (mesh-light.js)"]
    W --> GL["Prévia 3D (WebGL2 · Fallback 2D)"]
    LT --> GL
```

## Destaques

- **Geometria 3D fechada sem bibliotecas externas (`mesh.js`):** litofanias planas, curvas, coração, circular/oval, esfera oca e modo experimental de **imagem dupla sanfonada**, além de escoras triangulares destacáveis, alça para chaveiro, moldura, pés laterais, base de coração e escala de calibração.
- **Simulação física aproximada de luz em WebGL2 (`mesh-light.js`):** constrói uma BVH dos triângulos em Web Worker e lança raios Möller–Trumbore para somar o caminho real dentro do material (descontando cavidades ocas) sem consultar os pixels da foto.
- **Estúdio offline e portátil (`studio-core.js`, `app.js`):** ajuste automático de restrições geométricas, cancelamento de workers obsoletos, perfis de material no navegador e arquivos de projeto `.litholab.json` embutindo as imagens.
- **Qualidade verificada:** 80 testes automatizados (`node --test`) cobrindo fechamento das malhas (*watertight*), orientação das faces, volume, BVH ray-casting, autoajuste e fluxos de interface com DOM simulado.

## Como executar no Arch Linux, Windows ou macOS

1. Clone ou baixe este repositório.
2. Abra **`index.html`** em um navegador atualizado (Firefox ou Chromium). Também funciona sem Internet.
3. Envie uma imagem ou teste a paisagem de demonstração.
4. Ajuste os controles e clique em **Baixar STL**.
5. Abra o STL no **OrcaSlicer** ou **Orca-Flashforge**, confira a prévia fatiada e envie à impressora.

Nenhuma instalação de dependências é necessária. Os arquivos `index.html`, `styles.css`, `studio-core.js`, `mesh.js`, `mesh-light.js` e `app.js` precisam permanecer juntos.

## Recursos

- Litofanias planas e curvas (20° a 180°).
- Escala proporcional à imagem original, largura escolhida em milímetros.
- Espessuras mínima e máxima, borda espessa para rigidez.
- Resolução da malha, brilho, contraste, gama, inversão tonal e espelhamento.
- Prévia 3D rotacionável em WebGL2, com alternativa 2D quando WebGL2 estiver indisponível.
- Simulação **aproximada** da transmissão de luz, baseada na espessura (não é uma calibração de material).
- STL fechado, exportado em formato binário com posições em mm e orientação vertical (eixo Z).
- Estimativa de massa usando densidade de PLA de 1,24 g/cm³, sem contabilizar brim, suportes nem perdas.
- Aviso se a peça, na orientação atual, exceder o volume de 220 × 220 × 220 mm da Flashforge AD5X.

## Configuração inicial sugerida para Flashforge AD5X

- PLA branco ou natural difusor; bico padrão de 0,4 mm.
- Espessuras: **0,8 mm** (regiões claras) e **3,0 mm** (regiões escuras).
- Camada de **0,12 mm**; preencher o painel de forma totalmente sólida (normalmente **100% infill**).
- Imprimir **em pé**, com o plano da foto aproximadamente paralelo ao eixo Z, e usar **brim** para fixação.
- Baixar velocidade de paredes para aproximadamente **30–40 mm/s** como ponto inicial e testar.
- Se a peça mostrar furos ou uma região de contraste irregular, examine primeiro a prévia fatiada e confirme que as áreas finas estão sólidas.
- Litofanias brancas normais usam **um filamento**; o aplicativo não produz litofanias multicoloridas nem arquivos 3MF multiextrusor nesta versão.

**Importante:** STL não contém unidades internamente; o LithoLab usa milímetros por convenção. Confira as dimensões no fatiador. Para litofanias curvas, a largura configurada é a medida ao longo do arco (a extensão X real da peça é exibida na interface).

## Segurança e limitações

Arquivos de imagem ficam no seu próprio navegador e não são enviados para lugar algum. O aplicativo não envia instruções à impressora e não gera G-code. Visualizações e estimativas não substituem inspeção do STL e da prévia de camadas no fatiador. Superfícies de detalhes menores que o limite físico do bico podem não ser reproduzidas.

Imagens muito altas ou amostragem excessivamente fina geram muitas faces: o aplicativo limita a malha a 155 mil amostras para evitar travamentos. Aumente o espaçamento da malha quando necessário.

## Estrutura

```text
litholab/
├── index.html        # Interface
├── styles.css        # Aparência responsiva
├── studio-core.js    # Regras, validações e ajuste automático de configurações
├── mesh.js           # Gerador geométrico, formatos, acessórios e exportador STL
├── mesh-light.js     # Ray-casting BVH (Möller–Trumbore) para luz e translucidez 3D
├── app.js            # Imagens, controles, prévia WebGL2 e orquestração de workers
├── LICENSE
├── README.md
└── tests/
    ├── auto-settings.test.js
    ├── geometry.test.js
    ├── interface.test.js
    └── mesh-light.test.js
```

## Testes

Se você tiver Node.js instalado, execute na pasta do projeto:

```bash
node --test tests/*.test.js
```

## Evolução planejada

Modelos cilíndricos completos, acessórios para painéis curvos, exportação 3MF e testes de impressão específicos por material.

Licença: **MIT** (veja `LICENSE`).


## Novidades da versão 1.1

- **Enquadramento:** altura desejada (0 mantém a proporção), rotação em passos de 90°, zoom e posição horizontal/vertical. Largura e altura se referem à imagem; a borda é acrescentada por fora.
- **Comparação:** foto enquadrada, tons tratados e simulação iluminada com zoom sincronizado, intensidade e cor da luz. Sem calibração, a transmissão usa um coeficiente aproximado fixo; com calibração, interpola os brilhos medidos. A simulação é 2D e não reproduz a distribuição espacial de LEDs.
- **Processamento:** Web Worker criado localmente, prévia simplificada seguida da malha final. Alterações invalidam imediatamente a exportação e cancelam o trabalho anterior. Se Workers estiverem indisponíveis, há fallback síncrono que pode pausar a interface em malhas grandes. O limite de 155 mil amostras continua ativo.
- **Perfis de material:** salvam espessuras e curva de calibração no armazenamento deste navegador. Salvar com o mesmo nome substitui o perfil. Projetos são a alternativa portátil quando o armazenamento local não estiver disponível.
- **Projetos:** arquivo `.litholab.json` com imagem, formato, enquadramento, ajustes, iluminação e volume da impressora. A imagem é incorporada como PNG; o arquivo pode ser grande. Use “Salvar projeto” explicitamente antes de fechar a aba.
- **Impressora:** volume útil X/Y/Z configurável, inicialmente 220 mm em cada eixo. Dimensões maiores geram aviso no painel; acessórios que excedam o volume não são exportados.
- **Acessórios:** moldura aberta em cima para deslizar o painel e base com um canal para o painel e outro para um suporte de iluminação. São STLs separados para painéis **planos com borda ≥ 2 mm**. O segundo canal recebe um suporte removível de largura configurável; não inclui LEDs nem uma peça de suporte. A folga é total, não por lado. O encaixe ainda depende da precisão da impressão. A moldura usa lábios de 2 mm; a base recebe diretamente o painel, não o conjunto com moldura.

### Calibrar o material

1. Defina as espessuras mínima e máxima e baixe a escala de oito faixas. Ela mede 80 × 20 mm. As espessuras aparecem na interface, em ordem da esquerda para a direita olhando a face em relevo; as transições entre faixas são interpoladas pela malha.
2. Imprima com o filamento e o perfil que pretende usar na peça final.
3. Fotografe as faixas com a mesma luz por trás, exposição fixa e sem saturar os tons. Meça o brilho no centro de cada faixa em um editor de imagens. Essas leituras são uma calibração empírica para essa condição de captura.
4. Digite uma dupla `espessura brilho` por linha, com ponto decimal (por exemplo, `0.8 220`). O brilho vai de 0 a 255 e deve diminuir conforme a espessura aumenta. Pelo menos duas leituras são necessárias. Sem leituras, o mapeamento de tons continua linear.
5. Salve um perfil com o nome do filamento. Use espessuras mínima/máxima dentro do intervalo medido; valores interpolados são limitados aos ajustes atuais.

### Conferência antes da primeira impressão

- Abra `index.html`, carregue uma foto e confira recorte, rotação e tamanho.
- Mude rapidamente a largura: o botão de download deve ficar bloqueado até o modelo final estar pronto.
- Salve o projeto, recarregue a página e reabra o arquivo para conferir imagem e parâmetros.
- Abra o STL no fatiador e confira dimensões e prévia de camadas.
- Para acessórios, comece com uma amostra pequena de painel e encaixe para ajustar a folga antes de imprimir o conjunto completo.

Os testes automatizados cobrem fechamento e orientação das faces, volume, STL binário, calibração, recorte, acessórios e fluxos da interface com DOM simulado. Aparência, interação em navegador real e encaixes físicos exigem conferência adicional.

### Pés laterais para a moldura

Em **Impressora e acessórios**, use **Baixar par de pés laterais para moldura**. O STL contém dois pés idênticos e separados, apoiados na face de impressão; não é necessário duplicar a peça no fatiador.

- Encaixe um pé próximo de cada extremidade inferior da **moldura plana gerada pelo LithoLab**, com a moldura no canal central. Os pés não são dimensionados para encaixar diretamente no painel sem moldura.
- Cada pé mede 20 mm de largura e 14 mm de altura, com piso de 4 mm e canal de 10 mm de altura. A profundidade padrão é 80 mm, distribuída igualmente para frente e para trás; pode ser ajustada entre 40 e 160 mm.
- O canal considera a espessura externa da moldura (espessura máxima do painel + folga interna + 4 mm das paredes) e acrescenta a folga de encaixe dos pés. Gere moldura e pés com a mesma configuração de espessura e folga.
- Os pés ampliam o apoio contra tombamento nas duas direções. A estabilidade efetiva depende da altura do conjunto, da superfície de apoio e do encaixe; ainda não foi validada em impressão física.
- A profundidade é salva no projeto. O aplicativo verifica se o par cabe no volume da impressora antes de exportar.

### Visualizar a cor do filamento

Abra **Cor do filamento** para escolher branco, natural/marfim, vermelho, laranja, amarelo, verde, azul, roxo, rosa, cinza ou preto. O seletor de cor permite uma tonalidade personalizada.

A seleção atualiza o modelo 3D e a simulação iluminada imediatamente, sem reconstruir a malha. A cor da luz é independente e continua nos controles da simulação. A foto enquadrada e a imagem tratada permanecem como referências da fotografia.

A simulação combina a tonalidade escolhida, a cor/intensidade da luz e a transmissão calculada por espessura. Trata-se de uma aproximação visual por canais RGB, não de uma previsão calibrada da cor transmitida por um pigmento específico. A calibração de brilho existente continua sendo escalar; não mede a transmissão por canal de cor.

A cor acompanha o projeto e o perfil de material. Projetos e perfis antigos, sem essa informação, usam branco. O STL permanece geométrico: escolha o filamento correspondente no fatiador ou na impressora.

### Ver os pés no 3D

Com as escoras destacáveis desativadas, a opção **Mostrar moldura e pés laterais no 3D**, acima da prévia, permite ver os acessórios permanentes. Para um painel plano com borda de pelo menos 2 mm, o visualizador mostra o conjunto montado: painel dentro da moldura e um pé em cada extremidade inferior. A câmera considera as dimensões do conjunto inteiro.

Alterar a folga ou a profundidade dos pés atualiza a montagem. Desmarque a opção para inspecionar apenas a litofania. Em painéis curvos, bordas menores que 2 mm ou ajustes de encaixe inválidos, a prévia mostra apenas o painel e explica o motivo logo acima do 3D.

A montagem é apenas uma visualização. As medidas, massa, contagem de triângulos e o botão principal **Baixar STL** continuam correspondendo ao painel. Baixe a moldura e o par de pés em **Impressora e acessórios** para imprimir as peças separadamente. A preferência de exibir os acessórios fica salva no projeto.


### Escoras triangulares destacáveis para impressão

O modo **Escoras triangulares destacáveis** substitui os pés permanentes durante a impressão: gera duas paredes verticais nas laterais do painel, com abas triangulares que avançam para frente e para trás. Cada escora se conecta à **borda** por três pontes curtas. As escoras, as pontes e o painel formam uma única malha fechada, sem cascas sobrepostas.

- Ativado inicialmente para painéis planos; não é aplicado ao formato curvo. Projetos antigos abrem com esse modo desativado para preservar o STL anterior.
- Configuração inicial: altura de 75% do painel, avanço de 25 mm em cada direção, parede de 1,2 mm e espaço de 3 mm entre escora e painel para acesso ao alicate.
- A altura solicitada das pontes é 0,6 mm. Ela é arredondada para cima em múltiplos do passo vertical da malha; a altura efetiva aparece acima do 3D. A espessura de cada ponte é a espessura máxima da borda. Reduzir a altura das pontes reduz sua seção de ligação, mas a resistência ainda precisa ser verificada na impressão.
- Requer borda de pelo menos 2 mm e altura externa de pelo menos 20 mm. Se a malha não comportar três pontes separadas, o aplicativo pede para ajustar a altura da escora, a altura das pontes ou o espaçamento da malha.
- **O botão principal Baixar STL inclui as escoras.** A prévia 3D, o volume útil, a massa estimada e as dimensões também consideram as escoras. A simulação iluminada continua mostrando a imagem do painel.
- Nesse modo, a prévia de moldura e pés permanentes fica desabilitada. Esses acessórios ainda podem ser exportados para o tamanho do painel depois da remoção das escoras.

Imprima uma amostra pequena com o mesmo material e examine as pontes no fatiador. Depois da impressão, corte cada ponte no espaço lateral, apoiando o painel; não torça a escora contra a imagem. Podem restar pequenas marcas na borda. Sustentação e facilidade de remoção ainda não foram validadas fisicamente.

### Alça para chaveiro

Em **Alça para chaveiro**, ative **Adicionar alça com furo para argola** e escolha a quina superior esquerda ou direita, olhando a foto de frente.

- Disponível para painel plano com borda de pelo menos 2 mm. A alça se projeta acima da quina, sem cobrir a imagem.
- Furo ajustável de 3 a 12 mm (padrão: 5 mm) e parede ao redor do furo de 1,2 a 4 mm (padrão: 2 mm). A espessura no sentido frente/trás é a espessura máxima do painel.
- A largura externa da alça é arredondada para cima para coincidir com os vértices da malha. O furo recebe uma pequena compensação geométrica da discretização; tolerâncias de impressão continuam dependendo do material e do perfil.
- A alça é costurada à malha da borda, com furo passante, e está incluída no **STL principal**, na prévia 3D, nas dimensões e na massa estimada.
- Funciona junto com as escoras destacáveis. Se usar moldura e pés, a moldura conserva o tamanho do painel original e a alça fica acima da abertura superior.
- A escolha da quina e as dimensões ficam salvas no projeto. Projetos antigos abrem sem alça.

Confira o encaixe da argola e a resistência da alça em uma amostra impressa antes do uso. A validação automatizada verifica a geometria; o encaixe e a resistência física ainda não foram testados.

## Imagem dupla em lâmina sanfonada · experimental

O modo **Imagem dupla · experimental** distribui a foto A nas faces orientadas para a esquerda e a foto B nas faces orientadas para a direita. A frente do painel mantém faces planas no zigue-zague; cada foto altera somente o verso das suas faixas para controlar a espessura. As cristas e os vales têm faixas de espessura máxima, sem média entre as fotos. Não usa lentes nem exige impressão multicolorida.

### Como usar

1. Carregue a foto A no seletor principal.
2. Marque **Duas fotos em zigue-zague** e carregue a **Imagem B** no segundo seletor.
3. Ajuste o enquadramento de A nos controles habituais. B tem rotação, zoom e posição próprios e é recortada na mesma proporção física de A. Brilho, contraste, gama, espessuras e calibração são compartilhados.
4. Escolha dimensionar pela largura do ciclo (3–40 mm, padrão 16 mm) ou pela quantidade de dobras (2–80, respeitando o ciclo mínimo de 2,5 mm e o espaço necessário para a espessura das paredes). Ajuste a inclinação entre 30° e 65° (padrão 45°) e a faixa sem imagem entre 0,2 e 1,2 mm (padrão 0,4 mm). A faixa não pode ocupar mais da metade da largura de uma face. A malha inclui colunas nas bordas dessas faixas para preservar sua largura sem refinar o painel inteiro.
5. Use **Ver pela esquerda · A** e **Ver pela direita · B** no 3D. A prévia usa a transmissão por espessura para colorir as faces e respeita a cor do filamento e da luz. As duas imagens-alvo abaixo são referências isoladas, não uma previsão da separação óptica das fotos.
6. Baixe o STL principal, identificado por `-litofania-dupla-` no nome. Faça uma amostra pequena antes de imprimir a peça inteira.

O modo usa **painel plano com borda mínima de 2 mm**. Escoras destacáveis continuam disponíveis. A alça plana fica bloqueada neste modo porque seu encaixe exige uma borda superior plana. Moldura, base e pés permanentes da versão plana ficam indisponíveis: seus encaixes não foram adaptados para o painel corrugado. As dimensões e a massa incluem o zigue-zague e todos os elementos ativados.

A espessura nominal é compensada na direção da profundidade conforme a inclinação escolhida. As fotos não deformam a superfície externa das faces; os detalhes ficam no verso. Somente as bordas laterais fazem transição para o plano para acomodar as escoras. O topo e a base acompanham o sanfonado; não fecham os canais dos V. As faixas separadoras usam a espessura máxima, mas não são barreiras opacas, e a transmissão real pode atravessar mais de uma face. **A troca limpa entre imagens não foi validada em impressão**: pode haver sobreposição, perda de detalhe e dependência forte da iluminação e do ângulo. A prévia 3D não faz simulação óptica completa.

Projetos novos usam a versão 3 do arquivo `.litholab.json`, incorporando as duas imagens, os ajustes de B e os controles de geometria. Projetos das versões 1 e 2 continuam abrindo. Ao reexportar um projeto duplo antigo, o sistema usa a geometria melhorada, com inclinação de 45° e separação de 0,4 mm caso esses parâmetros estejam ausentes. O STL novo pode, portanto, diferir do antigo. O limite de projeto é 80 MB; se a incorporação das fotos ultrapassar esse limite, reduza as imagens. Nenhuma foto sai do navegador.


### Inspecionar e comparar o experimento

- **Identificar faces** troca temporariamente a aparência do 3D por azul para A, laranja para B e cinza para separação/bordas. É uma inspeção da atribuição geométrica, não um medidor de interferência óptica.
- Os botões de vista acompanham a inclinação: o ângulo de inspeção é `90° − inclinação + 8°`, para observar além da posição em que a face oposta estaria de perfil na geometria ideal. Essa margem é uma escolha de inspeção, não um ângulo ótimo calibrado. Continue girando a peça para comparar.
- **Teste A clara / B escura** e **Teste A escura / B clara** exportam dois STLs complementares sem substituir suas fotos, configurações ou o STL principal. As amostras mantêm o ciclo efetivo, a inclinação, as faixas e as espessuras; têm 28 mm de imagem em altura e borda de 2 mm. A largura é adaptada a 2–12 ciclos para preservar o período. Não incluem alça ou escoras e ignoram correções de tons/calibração para usar diretamente as espessuras mínima e máxima.
- Comece comparando o par com os ajustes padrão. Fotografe cada amostra das mesmas posições, com a mesma luz e exposição fixa. Depois altere apenas uma variável por rodada: inclinação, ciclo ou faixa. Mais dobras ou faixas mais largas não garantem menor mistura.
- O nome dos arquivos de teste registra o padrão, a inclinação, o ciclo e a faixa. As dimensões aparecem na interface e são conferidas contra o volume da impressora antes do download.

Os testes verificam que as fotos não alteram a frente, que as inclinações são preservadas na região das faces, que não há amostragem cruzada nas faixas e que os sólidos continuam fechados, inclusive com escoras. A alça permanece disponível no modo de imagem única. Isso valida a construção do arquivo, não a separação óptica na impressão real.

### Ajuste automático de configurações

O controle **Ajuste automático de configurações**, no início do painel, vem ligado. Ao editar um parâmetro, o sistema preserva esse campo e procura compatibilizar os dependentes: intervalo de espessuras, borda estrutural, dimensões mínimas, quantidade de dobras, faixa separadora, limite de pontos da malha e espaço para as pontes das escoras. A mensagem abaixo do controle mostra os valores anteriores e novos. A resolução só é reduzida quando necessária para respeitar o limite de pontos.

Os ajustes são aplicados juntos, após a validação da geometria. Se não houver uma solução dentro das regras implementadas sem substituir a última escolha, os valores ficam preservados e aparece uma explicação. Campos numéricos incompletos aguardam correção. O modo pode ser desligado para ajustes manuais e sua preferência é salva no projeto; abrir um projeto não recalcula automaticamente seus parâmetros.

Esse recurso concilia restrições geométricas, sem prometer qualidade óptica ótima. Não altera automaticamente o tratamento das fotos, a cor do filamento ou a iluminação. O volume da impressora continua sendo conferido no modelo gerado, com aviso quando excedido; não há redimensionamento automático para caber na mesa. A separação entre as imagens ainda depende de calibração e teste físico.

### Organização do estúdio

Os controles ficam agrupados em Imagem, Dimensões, Material e detalhes, Tons da imagem e Suportes e acabamento. Imagem e Dimensões começam abertos; os demais grupos podem ser expandidos pelo título, inclusive pelo teclado. A altura física fica junto da largura, com 0 para manter a proporção.

Abrir e salvar projeto ficam no topo. A prévia 3D, as dimensões externas e o botão de exportação aparecem antes da comparação de imagens e da simulação de iluminação, que pode ser expandida quando necessária. No desktop, o painel de ajustes tem rolagem própria; no celular, os atalhos superiores levam aos ajustes ou ao modelo e à exportação.


### Canais abertos no sanfonado

O gerador não achata mais as dobras no topo e na base. Frente e verso formam os limites de uma única lâmina de espessura variável; o fechamento do STL liga somente as bordas dessa lâmina, sem tampa atravessando os canais. As extremidades laterais mantêm a borda estrutural para encaixar as escoras.

Para impedir uma faixa maciça contínua na região das dobras, o ciclo efetivo deve satisfazer `ciclo / 2 × tan(ângulo) − espessura máxima / cos(ângulo) ≥ 0,4 mm`. A folga de 0,4 mm é uma margem geométrica escolhida pelo sistema, não uma garantia de impressão ou de separação óptica. O teste usa a espessura máxima inclusive nos separadores e funciona mesmo com as duas fotos totalmente escuras. Não verifica o trajeto da luz entre faces.

O ajuste automático aumenta o ciclo ou reduz o número de dobras quando necessário. Ao editar diretamente a quantidade, tenta aumentar a largura preservando essa escolha; se ultrapassar os limites, a configuração é rejeitada. Com ajuste desligado, a mesma validação impede exportar um sanfonado que fecharia os V. Projetos antigos mantêm os parâmetros salvos e podem precisar de ajuste; o STL regenerado usa a nova geometria.

O corte horizontal abaixo do 3D é extraído dos vértices na meia altura da peça. Verde mostra material; o fundo escuro mostra espaço aberto. Ele não inclui as escoras nem simula transmissão de luz. A alça de chaveiro plana não pode ser usada com o sanfonado aberto até que seu encaixe seja adaptado.

### Inspeção do relevo no 3D

A prévia 3D usa a mesma aparência sólida nos modos simples e duplo: cor do filamento e iluminação baseada nas normais da malha, sem colorir as faces pela transmissão calculada a partir da foto. A simulação iluminada continua disponível nas comparações 2D.

Ao entrar no modo duplo, a câmera mostra o verso, onde ficam as variações reais de espessura. O botão **Ver relevo no verso** retorna a essa vista; redefinir a câmera também usa essa orientação no modo duplo. As faces da frente continuam planas por construção. Identificar faces permanece como uma opção separada para distinguir A e B.

### Luz e translucidez no 3D

**Simular luz através da peça** calcula o caminho da luz na malha real. Um worker local constrói uma árvore espacial dos triângulos e lança raios a partir dos vértices em direção à luz. A soma considera os intervalos dentro do material, exclui os espaços vazios e inclui outras paredes e acessórios no caminho. Não consulta pixels das fotografias nem usa a espessura nominal como substituta da geometria.

O sombreado por normais permanece visível junto da transmissão. A luz é direcional e fixa no espaço do modelo: girar a câmera muda a vista, não a iluminação. O controle de posição gira a fonte; intensidade, cor e translucidez redesenham a prévia sem reconstruir o STL. Alterar a geometria ou a direção da luz refaz os raios em segundo plano. Enquanto o cálculo não termina, ou se o worker falhar, aparece a geometria sólida com um aviso. Resultados antigos são descartados.

A transmissão converte a distância no material usando a curva de calibração quando disponível, ou a aproximação padrão. Continua sendo uma aproximação por vértice, interpolada sobre os triângulos: não calcula espalhamento volumétrico, refração ou reflexões múltiplas e não valida a separação óptica na impressão. A curva calibrada mantém seus limites nas distâncias fora da faixa medida. Esses controles são salvos no projeto e não alteram o STL.

### Paredes finas no modo sanfonado

Ao ativar o modo duplo com ajuste automático ligado e espessuras ainda nos valores padrão de 0,8–3 mm, o sistema passa a usar 0,6–1,2 mm. Espessuras personalizadas, projetos carregados e o modo manual são preservados. Para um projeto já aberto, use **Usar parede fina · 0,6–1,2 mm** dentro de Imagem dupla. O botão altera a geometria e invalida o STL anterior até a nova geração; não modifica as fotos, a calibração, a inclinação ou o tratamento de tons.

Preto não é interpretado como fundo vazio: sem inversão de tons, corresponde à espessura máxima, também usada nas faixas separadoras. Reduzir esse máximo de 3 para 1,2 mm reduz a parede nominal mais grossa em 60%, mas pode clarear os tons escuros na impressão. O preset é um ponto de partida experimental e precisa de teste físico. Os valores continuam editáveis em Material e detalhes.

A opção **Iluminação de inspeção (ambiente e luzes de apoio)** pode ser desligada independentemente da luz de teste. Desligá-la remove o componente ambiente e as duas luzes fixas; as cores de identificação também ficam suspensas. Com a simulação ligada, resta somente a contribuição da fonte de teste, incluindo transmissão e iluminação direta. Com ambas desligadas — ou enquanto o cálculo da luz ainda estiver pendente — a peça fica escura. A preferência é salva no projeto; projetos antigos mantêm a iluminação de inspeção ligada por padrão. Alternar essa opção não recalcula os raios nem modifica o STL.

### Formatos de litofania

Em **Dimensões**, selecione Plana, Curva, **Coração**, **Circular / oval** ou **Esfera aberta**. Os novos formatos geram geometria real na prévia 3D e no STL e ficam salvos no projeto.

- Coração: placa com dois arcos superiores, entrada central suavizada e ponta inferior arredondada, adaptados da referência fornecida, com altura fixada em 87,5% da largura, para evitar alongamento pela proporção da foto; a foto é enquadrada no retângulo e recortada pelo contorno. Ajuste o recorte para manter o assunto dentro da peça.
- Circular / oval: placa elíptica. Defina largura e altura iguais para obter um círculo; altura 0 continua seguindo a proporção da foto.
- Esfera aberta: casca esférica de espessura variável, com exterior esférico e relevo no interior. O diâmetro externo é a largura mais duas bordas. A altura automática segue esse diâmetro; o corte inferior deixa uma abertura de aproximadamente 34% dele para iluminação. A foto usa recorte panorâmico 2:1 e envolve a esfera; a emenda recebe espessuras iguais dos dois lados. Não inclui suporte para lâmpada. A abertura geométrica não garante encaixe de um dispositivo específico.

Coração, circular e esfera usam imagem única. Escoras, alça e acessórios planos ficam indisponíveis nesses formatos; suas seleções são preservadas para voltar ao painel plano. O modo duplo usa somente o sanfonado. A esfera exige mais pontos de malha, por isso o ajuste automático considera sua circunferência ao escolher a resolução. Os testes verificam fechamento da malha, espessura da casca, exportação e restauração do projeto; orientação, suportes de impressão e resultado óptico ainda precisam de avaliação no fatiador e em amostra física.


### Base especializada para coração

Com o formato Coração, **Mostrar base ou acessórios compatíveis no 3D** exibe a base montada. Use **Impressora e acessórios → Baixar base para coração** para exportar seu STL separado. O STL principal continua contendo somente o coração.

A base tem piso de 4 mm, apoio à frente e atrás e um berço em pequenos degraus que acompanha o contorno inferior da malha gerada. Duas abas seguram a espessura do painel; o canal usa a espessura máxima mais a folga configurada. Ajuste **Folga total do encaixe** e **Profundidade dos pés / base do coração** antes de exportar. A folga também reserva espaço vertical para a inserção. A largura da base acompanha a largura do coração. Os limites da impressora são conferidos antes de baixar o acessório.

A sustentação e o encaixe físico precisam de uma amostra impressa. Os testes verificam a malha fechada, o canal livre entre as abas, a montagem na prévia e a exportação separada.
