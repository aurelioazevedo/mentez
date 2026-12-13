// Brinquedoteca: jogos terapêuticos para crianças, na teleconsulta (sincronizados) ou no consultório (mesma tela).
// Os jogos rodam no navegador (public/brinquedoteca.js); aqui ficam o catálogo com a ficha clínica de cada jogo
// e o registro do que aconteceu no jogo, que vai para a sessão (dado de saúde: cifrado, só quem registrou vê).
import { q, one, getSetting, setSetting } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { FEATURES } from './html.js';
import crypto from 'node:crypto';
import * as Tenancy from './tenancy.js';
import { sheetOf, CONDICOES } from './play-fichas.js';
import * as Decks from './decks.js';

// Módulo ligado por padrão (Configurações → Brinquedoteca para desligar)
export async function isOn() {
  const v = await getSetting('mod_brinquedoteca').catch(() => null);
  const on = v !== '0';
  FEATURES.brinquedoteca = on;
  return on;
}
export async function setOn(on) { await setSetting('mod_brinquedoteca', on ? '1' : '0'); FEATURES.brinquedoteca = !!on; }

export const GROUPS = { emocoes: 'Emoções', regulacao: 'Calma e ansiedade', autoestima: 'Autoestima', social: 'Convivência e empatia', vinculo: 'Vínculo e expressão', narrativa: 'Histórias e linguagem', cognitivo: 'Atenção e memória', leitura: 'Letras e palavras', numeros: 'Números', blocos: 'Jogos de blocos', tabuleiro: 'Jogos em dupla', ferramentas: 'Ferramentas terapêuticas (adolescentes e adultos)', baralhos: 'Baralhos terapêuticos' };
// ficha clínica de cada jogo (o funcionamento está em public/brinquedoteca.js, com o mesmo id)
export const GAMES = [
  { id: 'termometro', emoji: '🌡️', title: 'Termômetro das Emoções', group: 'emocoes', ages: [4, 12], turn: false,
    goal: 'Nomear a emoção do momento e quanto ela está forte.', how: 'Use no começo e no fim da sessão. A criança escolhe a emoção e pinta o termômetro de 1 a 5.',
    observe: 'Mudança entre o começo e o fim da sessão; emoções que se repetem ao longo das semanas.' },
  { id: 'roleta', emoji: '🎡', title: 'Roleta das Emoções', group: 'emocoes', ages: [5, 12], turn: false,
    goal: 'Falar sobre emoções a partir de situações vividas.', how: 'Gire a roleta. Para a emoção sorteada, a criança conta uma vez em que se sentiu assim (ou o que faz o corpo sentir).',
    observe: 'Emoções evitadas ou difíceis de nomear; o que a criança faz quando sente cada uma.' },
  { id: 'perguntas', emoji: '❓', title: 'Cartas de Perguntas', group: 'vinculo', ages: [5, 12], turn: true,
    goal: 'Abrir conversa de forma leve sobre escola, família, amigos e sentimentos.', how: 'Escolha o baralho (ou escreva as suas perguntas). Cada um vira uma carta na sua vez e responde.',
    observe: 'Temas que geram mais conversa ou resistência.' },
  { id: 'preocupacoes', emoji: '📦', title: 'Caixa das Preocupações', group: 'regulacao', ages: [6, 12], turn: false,
    goal: 'Externalizar preocupações e separar o que dá para resolver do que não está sob controle.', how: 'A criança escreve cada preocupação num papel, separa em “posso fazer algo” ou “não depende de mim” e guarda na caixa.',
    observe: 'Quantidade e tipo de preocupação; capacidade de diferenciar o que está sob controle.' },
  { id: 'balao', emoji: '🎈', title: 'Respiração do Balão', group: 'regulacao', ages: [4, 12], turn: false,
    goal: 'Praticar respiração lenta para acalmar o corpo.', how: 'Siga o balão: encher (inspirar), segurar e esvaziar (expirar). Comece com 3 ciclos.',
    observe: 'Facilidade em seguir o ritmo; como a criança diz que o corpo ficou depois.' },
  { id: 'memoria', emoji: '🧠', title: 'Jogo da Memória', group: 'cognitivo', ages: [4, 12], turn: true,
    goal: 'Memória de trabalho visual, atenção e espera da vez.', how: 'Vire duas cartas por vez. Acertou o par, joga de novo. Escolha 8, 12 ou 16 cartas.',
    observe: 'Estratégia, tolerância ao erro e à espera, reação ao perder.' },
  { id: 'sequencia', emoji: '🔆', title: 'Sequência Luminosa', group: 'cognitivo', ages: [4, 11], turn: false,
    goal: 'Memória sequencial e atenção sustentada.', how: 'Observe as formas que acendem e repita na mesma ordem. A cada acerto a sequência cresce.',
    observe: 'Maior sequência alcançada; impulsividade (toques antes da hora).' },
  { id: 'desenho', emoji: '🎨', title: 'Desenhando Juntos', group: 'vinculo', ages: [3, 12], turn: false,
    goal: 'Expressão livre e vínculo pelo desenho compartilhado.', how: 'Terapeuta e criança desenham no mesmo quadro. Sugestões: “desenhe sua família”, “um lugar onde você se sente bem”.',
    observe: 'Temas, cores e elementos do desenho; como a criança divide o espaço.' },
  { id: 'palavra', emoji: '🔤', title: 'Adivinhe a Palavra', group: 'cognitivo', ages: [6, 12], turn: false,
    goal: 'Vocabulário, raciocínio e tolerância à frustração.', how: 'Descubra a palavra secreta letra por letra antes de estourar os balões. A palavra pode ser sorteada ou escrita pelo terapeuta.',
    observe: 'Estratégia de escolha das letras; reação aos erros.' },
  { id: 'quatro', emoji: '🔴', title: 'Quatro em Linha', group: 'tabuleiro', ages: [6, 99], turn: true,
    goal: 'Planejamento, antecipação e respeito às regras e à vez.', how: 'Cada um solta uma peça por vez numa coluna. Vence quem alinhar quatro (em pé, deitado ou na diagonal).',
    observe: 'Planejamento, controle inibitório, como lida com ganhar e perder.' },
  { id: 'damas', emoji: '⚪', title: 'Damas', group: 'tabuleiro', ages: [6, 99], turn: true,
    goal: 'Raciocínio estratégico, atenção e espera da vez.', how: 'Mova na diagonal, capture pulando a peça do outro e vire dama ao chegar na última linha.',
    observe: 'Planejamento, tolerância à frustração, respeito às regras.' },

  // ---- catálogo ampliado (public/brinquedoteca-jogos.js) ----
  { id: 'carinhas', emoji: '🙂', title: 'Que Carinha é Essa?', group: 'emocoes', ages: [4, 8], turn: false,
    goal: 'Reconhecer expressões faciais e ampliar o vocabulário das emoções.', how: 'Mostre a carinha e peça para a criança dizer qual emoção é. Depois pergunte o que deixa alguém assim.',
    observe: 'Emoções confundidas entre si (ex.: medo e surpresa); emoções que a criança evita nomear.' },
  { id: 'emocena', emoji: '😊', title: 'Que Emoção é Essa?', group: 'emocoes', ages: [5, 10], turn: false,
    goal: 'Ligar situações do dia a dia às emoções que elas despertam.', how: 'Leia a situação, a criança escolhe a carinha. Pergunte se já aconteceu com ela e o que fez.',
    observe: 'Situações em que a criança atribui emoções inesperadas; relatos pessoais que surgem.' },
  { id: 'emojogo', emoji: '⚽', title: 'Emoções no Jogo', group: 'emocoes', ages: [6, 12], turn: false,
    goal: 'Reconhecer emoções em situações sociais do esporte e pensar em como lidar com elas.', how: 'Para cada lance, a criança escolhe a emoção do jogador e propõe o que ajudaria.',
    observe: 'Reação a perder, a injustiças e à pressão; estratégias que a criança sugere.' },
  { id: 'calma', emoji: '🧘', title: 'Cantinho da Calma', group: 'regulacao', ages: [4, 12], turn: false,
    goal: 'Regular o corpo com respiração e atenção aos sentidos (5-4-3-2-1).', how: 'Sigam os passos juntos, devagar. No fim, a criança dá uma nota de 1 a 5 para a calma.',
    observe: 'Nota antes e depois; passos que a criança mais gosta para usar em casa.' },
  { id: 'arvore', emoji: '🌳', title: 'Árvore das Qualidades', group: 'autoestima', ages: [5, 10], turn: false,
    goal: 'Fortalecer a autoestima reconhecendo qualidades próprias.', how: 'Cada qualidade vira uma folha na árvore. Use “Me dá uma ideia” quando a criança travar.',
    observe: 'Dificuldade para achar qualidades; qualidades ligadas a desempenho ou a relações.' },
  { id: 'brasao', emoji: '🛡️', title: 'Brasão de Mim', group: 'autoestima', ages: [6, 11], turn: false,
    goal: 'Autoconhecimento: talentos, vínculos, sonhos e conquistas.', how: 'Preencham as quatro partes do brasão. Pode ser retomado em outras sessões.',
    observe: 'Partes vazias ou muito cheias; pessoas citadas como importantes.' },
  { id: 'pote', emoji: '🫙', title: 'Pote da Gratidão', group: 'autoestima', ages: [6, 11], turn: false,
    goal: 'Treinar a atenção ao que é bom e o pensamento positivo.', how: 'A criança coloca no pote coisas boas da semana. Cada uma vira uma moedinha.',
    observe: 'Facilidade em lembrar coisas boas; temas recorrentes.' },
  { id: 'espelho', emoji: '🪞', title: 'Espelho Gentil', group: 'autoestima', ages: [5, 10], turn: false,
    goal: 'Construir frases positivas sobre si (autoafirmação).', how: 'A criança escreve ou escolhe frases gentis e lê em voz alta.',
    observe: 'Resistência a frases positivas; frases que a criança aceita com mais facilidade.' },
  { id: 'estrela', emoji: '⭐', title: 'Estrela que Cresce', group: 'autoestima', ages: [6, 10], turn: false,
    goal: 'Valorizar a tentativa e a mentalidade de crescimento.', how: 'Cada coisa que a criança tentou (mesmo sem conseguir) faz a estrela crescer.',
    observe: 'Como a criança fala dos erros; mudança no discurso sobre “não consigo”.' },
  { id: 'gentis', emoji: '✨', title: 'Palavrinhas Gentis', group: 'social', ages: [4, 8], turn: false,
    goal: 'Habilidades sociais e comunicação respeitosa (por favor, obrigado, desculpa, com licença).', how: 'Para cada situação, a criança escolhe como falar e vê o que acontece. Dá para encenar.',
    observe: 'Escolhas impulsivas; como a criança percebe o efeito das palavras no outro.' },
  { id: 'empatia', emoji: '💞', title: 'No Lugar do Outro', group: 'social', ages: [6, 11], turn: false,
    goal: 'Empatia e reconhecimento das emoções do outro.', how: 'Vire a carta, imagine como a pessoa se sente e o que ajudaria. Anote a resposta.',
    observe: 'Capacidade de tomar a perspectiva do outro; respostas de ajuda ou de afastamento.' },
  { id: 'missoes', emoji: '🌟', title: 'Missões do Bem', group: 'social', ages: [6, 11], turn: false,
    goal: 'Estimular comportamentos pró-sociais com tarefas práticas.', how: 'Sorteie uma missão para cumprir até a próxima sessão e combine quando e com quem.',
    observe: 'Engajamento; retome na sessão seguinte como foi cumprir a missão.' },
  { id: 'cenas', emoji: '🎭', title: 'Resolve a Cena', group: 'social', ages: [7, 12], turn: false,
    goal: 'Resolução de conflitos e tomada de perspectiva.', how: 'Leia o conflito, a criança escolhe uma saída e vê a consequência. Encenem as alternativas.',
    observe: 'Tendência a saídas agressivas ou evitativas; flexibilidade para buscar outras saídas.' },
  { id: 'juiz', emoji: '⚖️', title: 'Juiz Justo', group: 'social', ages: [8, 12], turn: false,
    goal: 'Raciocínio moral, empatia e senso de justiça.', how: 'A criança é o juiz: decide o dilema e explica o porquê.',
    observe: 'Argumentos usados (regras, consequências, sentimentos dos outros).' },
  { id: 'escolhas', emoji: '🛤️', title: 'Trilha das Escolhas', group: 'social', ages: [7, 12], turn: false,
    goal: 'Relacionar escolhas, comportamentos e consequências.', how: 'Para cada situação, escolha um caminho e veja a consequência. Converse sobre situações parecidas da vida da criança.',
    observe: 'Antecipação de consequências; escolhas que a criança reconhece fazer no dia a dia.' },
  { id: 'campeao', emoji: '🏆', title: 'Trilha do Campeão', group: 'narrativa', ages: [7, 12], turn: false,
    goal: 'Tomada de decisão, resiliência e narrativa de superação.', how: 'Acompanhem a jornada de um atleta fase a fase, decidindo o que ele faz diante de cada obstáculo.',
    observe: 'Como a criança lida com frustração e erro na história; paralelos com a própria vida.' },
  { id: 'historias', emoji: '📖', title: 'Fábrica de Histórias', group: 'narrativa', ages: [6, 11], turn: false,
    goal: 'Expressão verbal, criatividade e organização da narrativa.', how: 'Sorteie personagem, lugar e problema e inventem juntos começo, meio e fim.',
    observe: 'Temas projetados na história; como o problema é resolvido.' },
  { id: 'ordem', emoji: '🗂️', title: 'Ordena a História', group: 'narrativa', ages: [5, 10], turn: false,
    goal: 'Sequenciamento, causa e efeito e organização temporal.', how: 'Os quadrinhos vêm embaralhados; a criança toca na ordem certa e depois conta a história.',
    observe: 'Erros de sequência; qualidade do reconto.' },
  { id: 'floresta', emoji: '🌲', title: 'Contos da Floresta', group: 'narrativa', ages: [5, 9], turn: false,
    goal: 'Compreensão verbal, inferência e teoria da mente.', how: 'Leia o conto (ou deixe a criança ler) e responda à pergunta sobre o que está por trás da história.',
    observe: 'Inferências sobre intenções e sentimentos dos personagens.' },
  { id: 'rabisco', emoji: '✏️', title: 'Rabisco Mágico', group: 'vinculo', ages: [5, 12], turn: false,
    goal: 'Expressão criativa, coordenação motora fina e vínculo.', how: 'Um faz um rabisco qualquer e o outro transforma em desenho. Depois deem um nome e contem a história.',
    observe: 'O que a criança projeta no rabisco; abertura para a troca.' },
  { id: 'pontinhos', emoji: '🔵', title: 'Quantos Pontinhos?', group: 'numeros', ages: [5, 9], turn: false,
    goal: 'Subitização e estimativa de quantidades.', how: 'Os pontinhos aparecem por pouco tempo; a criança escolhe quantos eram.',
    observe: 'Até que quantidade reconhece sem contar; impulsividade.' },
  { id: 'contarapida', emoji: '🚀', title: 'Conta Relâmpago', group: 'numeros', ages: [7, 12], turn: false,
    goal: 'Fluência em cálculo mental e decisão sob tempo.', how: 'Resolva a conta antes de a barrinha acabar. Ajuste o nível nas opções.',
    observe: 'Reação à pressão do tempo; estratégias de cálculo.' },
  { id: 'tabuada', emoji: '✖️', title: 'Tabuada Turbo', group: 'numeros', ages: [7, 11], turn: false,
    goal: 'Automatizar a tabuada.', how: 'Escolha uma tabuada ou misture. Comemore os acertos e revise os erros no registro.',
    observe: 'Fatos que mais erra; tempo de resposta.' },
  { id: 'probleminhas', emoji: '🧮', title: 'Probleminhas', group: 'numeros', ages: [6, 10], turn: false,
    goal: 'Resolução de problemas e raciocínio matemático.', how: 'Leia o problema, peça para a criança contar como pensou e escolha a resposta.',
    observe: 'Compreensão do enunciado; escolha da operação.' },
  { id: 'placar', emoji: '🔢', title: 'Placar da Partida', group: 'numeros', ages: [6, 12], turn: false,
    goal: 'Raciocínio numérico em situações concretas.', how: 'Olhe o placar e responda quantos gols, quem ganhou e a diferença.',
    observe: 'Comparação de quantidades; atenção à pergunta.' },
  { id: 'achaestrela', emoji: '🔍', title: 'Ache o Alvo', group: 'cognitivo', ages: [5, 9], turn: false,
    goal: 'Atenção seletiva e busca visual com distratores.', how: 'Procure a figura pedida (forma e cor) no meio das outras.',
    observe: 'Escolha de figuras parecidas (só a cor ou só a forma certa); estratégia de busca.' },
  { id: 'muda', emoji: '🦎', title: 'Muda a Regra', group: 'cognitivo', ages: [5, 10], turn: false,
    goal: 'Flexibilidade cognitiva e inibição (troca de regra).', how: 'Junte a carta pela cor ou pela forma, conforme a regra da vez. A regra muda a cada três cartas.',
    observe: 'Erros logo depois da troca de regra (perseveração).' },
  { id: 'setas', emoji: '➡️', title: 'Setas Espertas', group: 'cognitivo', ages: [7, 12], turn: false,
    goal: 'Controle inibitório e flexibilidade.', how: 'Seta azul: mesmo lado. Seta laranja: lado contrário. Responda antes do tempo acabar.',
    observe: 'Erros nas setas laranja; impulsividade.' },
  { id: 'semaforo', emoji: '🚦', title: 'Sinal Verde, Sinal Vermelho', group: 'cognitivo', ages: [5, 10], turn: false,
    goal: 'Controle inibitório (vai/não vai) e atenção sustentada.', how: 'Toque só no sinal verde. No vermelho, segure a mão.',
    observe: 'Toques no vermelho (impulsividade) e verdes perdidos (desatenção).' },
  { id: 'goleiro', emoji: '🧤', title: 'Goleiro Ligeiro', group: 'cognitivo', ages: [6, 12], turn: false,
    goal: 'Tempo de reação, atenção e inibição.', how: 'Defenda tocando no lado da bola. Bola de praia não se defende!',
    observe: 'Velocidade e erros por impulso.' },
  { id: 'nomeia', emoji: '⚡', title: 'Nomeia Rápido', group: 'cognitivo', ages: [5, 9], turn: false,
    goal: 'Nomeação automática rápida e acesso ao vocabulário.', how: 'A criança diz em voz alta o nome das cores ou bichos, em ordem, o mais rápido possível. A terapeuta para o cronômetro.',
    observe: 'Tempo total e hesitações; compare entre sessões.' },
  { id: 'cestas', emoji: '🧺', title: 'Cestas de Palavras', group: 'leitura', ages: [4, 9], turn: false,
    goal: 'Vocabulário e categorização.', how: 'Cada palavra vai para a sua cesta. Leia junto com a criança quando preciso.',
    observe: 'Categorias confundidas; justificativas da criança.' },
  { id: 'time', emoji: '📋', title: 'Monte o Time', group: 'cognitivo', ages: [7, 12], turn: false,
    goal: 'Planejamento, categorização e flexibilidade.', how: 'Como um técnico, coloque cada cartão no lugar certo do time ou do jogo.',
    observe: 'Organização e uso de critérios.' },
  { id: 'silabas', emoji: '👏', title: 'Palmas das Sílabas', group: 'leitura', ages: [5, 9], turn: false,
    goal: 'Consciência fonológica: segmentação em sílabas.', how: 'Falem a palavra batendo palmas em cada sílaba e escolham quantas foram.',
    observe: 'Palavras longas ou com sílabas complexas que geram erro.' },
  { id: 'montapalavra', emoji: '🏭', title: 'Monta a Palavra', group: 'leitura', ages: [6, 8], turn: false,
    goal: 'Consciência silábica e decodificação.', how: 'Escolha a sílaba que falta para completar a palavra.',
    observe: 'Trocas de sílabas parecidas.' },
  { id: 'rimas', emoji: '🎵', title: 'Caça-Rimas', group: 'leitura', ages: [4, 8], turn: false,
    goal: 'Consciência fonológica: rimas.', how: 'Leia a palavra e escolha a que rima. Falar em voz alta ajuda.',
    observe: 'Escolhas pelo significado em vez do som.' },
  { id: 'cacaerro', emoji: '🔎', title: 'Detetive da Escrita', group: 'leitura', ages: [6, 10], turn: false,
    goal: 'Atenção à ortografia e autocorreção.', how: 'Ache a palavra escrita errado entre três.',
    observe: 'Tipos de erro que a criança não percebe.' },
  { id: 'palavraflash', emoji: '🪄', title: 'Palavra Relâmpago', group: 'leitura', ages: [6, 9], turn: false,
    goal: 'Leitura global da palavra (rota lexical) e fluência.', how: 'A palavra aparece rapidinho; a criança escolhe qual era. Ajuste o tempo nas opções.',
    observe: 'Confusões entre palavras parecidas.' },
  { id: 'leitor', emoji: '🕵️', title: 'Leitor Detetive', group: 'leitura', ages: [7, 11], turn: false,
    goal: 'Compreensão leitora literal e inferencial.', how: 'Leia o textinho e responda. Algumas respostas estão no texto, outras se descobrem pelas pistas.',
    observe: 'Diferença entre perguntas literais e de inferência.' },
  // ---------- lote 2 ----------
  { id: 'caixinhas', emoji: '🔲', title: 'Caixinhas', group: 'tabuleiro', ages: [6, 12], turn: true,
    goal: 'Planejamento, antecipação e controle do impulso.', how: 'Cada um faz um risquinho por vez entre dois pontos. Quem fecha uma caixinha marca ponto e joga de novo.',
    observe: 'Se evita deixar a terceira linha para o outro; reação ao ver o outro fechar várias caixinhas.' },
  { id: 'batalha', emoji: '🚢', title: 'Batalha no Mar', group: 'tabuleiro', ages: [7, 12], turn: true,
    goal: 'Raciocínio espacial, memória e estratégia.', how: 'Cada um tem quatro barcos escondidos num mar 6 × 6. Na sua vez, escolha uma casa do mar do outro: acertou, joga de novo.',
    observe: 'Se usa os acertos para procurar ao redor; paciência e tolerância aos tiros na água.' },
  { id: 'domino', emoji: '🁫', title: 'Dominó', group: 'tabuleiro', ages: [5, 12], turn: true,
    goal: 'Correspondência de números, planejamento e espera da vez.', how: 'Encaixe uma peça com o mesmo número de uma das pontas. Sem peça que sirva, compre do monte ou passe. Vence quem bater.',
    observe: 'Contagem dos pontos, escolha da peça, reação a ter que comprar.' },
  { id: 'xadrez', emoji: '♟️', title: 'Xadrez', group: 'tabuleiro', ages: [7, 99], turn: true,
    goal: 'Planejamento, pensamento consequencial e atenção sustentada.', how: 'Toque numa peça para ver onde ela pode ir. Com dicas, as peças em perigo ficam com borda vermelha. O peão vira dama automaticamente.',
    observe: 'Se olha as ameaças antes de jogar, impulsividade nas trocas, persistência em partidas longas.' },
  { id: 'penalti', emoji: '🥅', title: 'Pênalti Certeiro', group: 'tabuleiro', ages: [5, 12], turn: true,
    goal: 'Teoria da mente, lidar com ganhar e perder.', how: 'O batedor escolhe o canto sem o goleiro ver; o goleiro tenta adivinhar. Cinco cobranças para cada um e, se empatar, alternadas.',
    observe: 'Se tenta prever o outro ou repete sempre o mesmo canto; reação ao perder a cobrança.' },
  { id: 'adedonha', emoji: '✋', title: 'Adedonha Relâmpago', group: 'leitura', ages: [8, 12], turn: false,
    goal: 'Fluência verbal, vocabulário e flexibilidade sob tempo.', how: 'Sorteie a letra e escreva uma palavra por categoria (nome, animal, fruta, cor, objeto, lugar). Palavra igual à do outro vale 5, diferente vale 10.',
    observe: 'Velocidade de acesso às palavras, ortografia, como lida com a pressão do tempo.' },
  { id: 'escondida', emoji: '🟩', title: 'Palavra Escondida', group: 'leitura', ages: [8, 99], turn: false,
    goal: 'Raciocínio dedutivo e consciência ortográfica.', how: 'Descubra a palavra de 5 letras em até 6 tentativas. Verde: letra no lugar certo; amarelo: a letra existe em outro lugar.',
    observe: 'Se usa as pistas das cores; persistência diante do erro.' },
  { id: 'letras', emoji: '🔠', title: 'Letras Escondidas', group: 'leitura', ages: [6, 12], turn: false,
    goal: 'Atenção visual, varredura e reconhecimento de palavras.', how: 'Ache as palavras do tema na grade: toque na primeira e na última letra. No difícil, há diagonais e palavras de trás para frente.',
    observe: 'Estratégia de busca (linha por linha ou ao acaso), atenção a detalhes.' },
  { id: 'cruzadinha', emoji: '✏️', title: 'Cruzadinha', group: 'leitura', ages: [7, 12], turn: false,
    goal: 'Vocabulário, compreensão de dicas e escrita.', how: 'Escolha uma dica, conte as letras e escreva a palavra. As letras que se cruzam ajudam nas outras.',
    observe: 'Compreensão das dicas, ortografia, uso das letras já reveladas.' },
  { id: 'junta', emoji: '🍉', title: 'Junta Frutas', group: 'cognitivo', ages: [7, 12], turn: false,
    goal: 'Planejamento, atenção e tolerância à frustração.', how: 'Deslize (setas, teclado ou dedo): duas frutas iguais viram a próxima fruta da fila, até chegar à melancia.',
    observe: 'Se planeja os movimentos ou desliza ao acaso; reação ao fim de jogo.' },
  { id: 'encaixa', emoji: '🟦', title: 'Encaixa Blocos', group: 'blocos', ages: [6, 17], turn: false,
    goal: 'Planejamento, raciocínio visuoespacial e tolerância à frustração.', how: 'Arraste cada uma das três peças para o tabuleiro (ou toque na peça e depois no lugar). Linha ou coluna cheia some. Acaba quando nenhuma peça cabe. Sem tempo.',
    observe: 'Se planeja onde cada peça vai caber ou encaixa ao acaso; como reage quando o tabuleiro aperta e no fim de jogo.' },
  { id: 'encaixadupla', emoji: '🤝', title: 'Encaixa em Dupla', group: 'blocos', ages: [6, 17], turn: true,
    goal: 'Cooperação, esperar a vez e planejar junto.', how: 'Mesmo tabuleiro de encaixar, mas cada um põe uma peça na sua vez. Os pontos são somados (juntos) e também aparecem os de cada um.',
    observe: 'Se a criança pede e aceita sugestões; como lida quando a jogada do outro atrapalha o plano dela.' },
  { id: 'blocosemo', emoji: '🌈', title: 'Blocos das Emoções', group: 'blocos', ages: [6, 12], turn: false,
    goal: 'Falar de emoções de um jeito leve, dentro de um jogo de encaixar.', how: 'Cada cor é uma emoção. Ao completar uma linha, aparece uma pergunta sobre a emoção que mais tinha nela; a criança conta e o jogo continua.',
    observe: 'Emoções que a criança evita ou fala com facilidade; se busca ou foge de completar linhas de certas cores.' },
  { id: 'chuvablocos', emoji: '🧱', title: 'Chuva de Blocos', group: 'blocos', ages: [7, 17], turn: false,
    goal: 'Atenção sustentada, rapidez de decisão e rotação mental.', how: 'As peças caem: mova, gire e encaixe para completar linhas. Escolha a velocidade nas opções; a cada 8 linhas o nível sobe. Funciona com teclado, botões ou deslizando o dedo.',
    observe: 'Impulsividade (derrubar sem olhar), reação ao erro e ao fim de jogo, persistência.' },
  { id: 'chuvacalma', emoji: '🐢', title: 'Chuva Calma', group: 'blocos', ages: [6, 12], turn: false,
    goal: 'Tolerância à frustração e autorregulação, sem pressão de perder.', how: 'Peças caindo devagar, sem fim de jogo: se o tabuleiro encher, ele é limpo e os pontos continuam. O botão Pausa para respirar para o jogo com um convite à respiração.',
    observe: 'Como a criança reage quando o tabuleiro enche; se usa a pausa para se acalmar.' },
  { id: 'robo', emoji: '🤖', title: 'Rota do Robô', group: 'cognitivo', ages: [5, 12], turn: false,
    goal: 'Sequenciamento, planejamento e lateralidade.', how: 'Monte toda a sequência de setas antes de apertar Rodar. O robô precisa chegar à estrela sem bater nas pedras. São 8 fases.',
    observe: 'Se planeja o caminho inteiro, confusão entre direita e esquerda, como corrige o erro.' },
  { id: 'ceu', emoji: '🌌', title: 'Céu Estrelado', group: 'cognitivo', ages: [5, 12], turn: false,
    goal: 'Memória de trabalho visuoespacial.', how: 'As estrelas brilham uma de cada vez; toque nelas na mesma ordem (ou na ordem inversa, nas opções). A sequência cresce a cada acerto.',
    observe: 'Maior sequência (compare entre sessões), estratégias como apontar ou nomear.' },
  { id: 'bandeiras', emoji: '🏳️', title: 'Bandeiras do Mundo', group: 'cognitivo', ages: [7, 12], turn: false,
    goal: 'Atenção a detalhes, memória e curiosidade.', how: 'Descubra de que país é cada bandeira. Nas opções, escolha só as mais conhecidas ou todas.',
    observe: 'Atenção a cores e formas, interesse pelos países.' },
  { id: 'memesporte', emoji: '🏅', title: 'Memória do Esporte', group: 'cognitivo', ages: [4, 12], turn: true,
    goal: 'Memória visual, atenção e espera da vez.', how: 'Jogo da memória em dupla com cartas de esportes. Cada um vira duas cartas por vez.',
    observe: 'Estratégia de memorização e respeito à vez.' },
  { id: 'vulcao', emoji: '🌋', title: 'Vulcão da Raiva', group: 'emocoes', ages: [5, 12], turn: false,
    goal: 'Reconhecer a raiva, seus gatilhos e sinais no corpo, e treinar formas de esfriar.', how: 'Marque quanto o vulcão está quente (0 a 10), o que esquentou, onde a raiva aparece no corpo e o que ajuda a esfriar. Cada respiração esfria um pouco.',
    observe: 'Gatilhos que se repetem, sinais corporais, estratégias que a criança escolhe.' },
  { id: 'familia', emoji: '🏡', title: 'Mapa da Família', group: 'vinculo', ages: [5, 12], turn: false,
    goal: 'Mapear vínculos e proximidade afetiva.', how: 'Coloque cada pessoa importante no mapa: bem pertinho, perto ou mais longe de você, com uma carinha do sentimento.',
    observe: 'Quem fica perto e quem fica longe, quem foi lembrado e quem faltou, sentimentos associados.' },
  { id: 'quebra', emoji: '🧩', title: 'Quebra-cabeça Tranquilo', group: 'regulacao', ages: [4, 12], turn: false,
    goal: 'Atenção sustentada e calma, sem pressão de tempo.', how: 'Toque numa peça e depois em outra para trocá-las de lugar até formar a imagem. Não tem relógio.',
    observe: 'Ritmo, persistência e estado de calma ao final.' },
  { id: 'imaginei', emoji: '💭', title: 'Imaginei × Aconteceu', group: 'regulacao', ages: [8, 12], turn: false,
    goal: 'Testar previsões ansiosas comparando com o que aconteceu de fato.', how: 'Antes de uma situação que preocupa, escreva o que imagina e dê uma nota. Depois, registre o que aconteceu e compare as notas.',
    observe: 'Catastrofização, diferença entre as notas ao longo das sessões.' },
  // ---- ferramentas para adolescentes e adultos (public/brinquedoteca-jogos4.js) ----
  { id: 'registro', emoji: '🧾', title: 'Registro de Pensamentos', group: 'ferramentas', ages: [13, 99], turn: false,
    goal: 'Identificar pensamentos automáticos, examinar as evidências e construir um pensamento alternativo.', how: 'Preencham juntos, etapa por etapa: situação, pensamento (quanto acredita), emoção (intensidade), evidências a favor e contra, pensamento alternativo e a emoção depois.',
    observe: 'Temas e crenças que se repetem nos registros; mudança na intensidade da emoção e na crença no pensamento.' },
  { id: 'distorcoes', emoji: '🕵️', title: 'Detetive das Distorções', group: 'ferramentas', ages: [12, 99], turn: false,
    goal: 'Psicoeducação sobre distorções cognitivas: reconhecer as armadilhas do pensamento em frases do dia a dia.', how: 'Leia a frase e escolha a armadilha. Depois de cada resposta, conversem sobre um jeito mais equilibrado de pensar. Nas opções, escolha 10, 20 ou 30 frases.',
    observe: 'Distorções que o paciente reconhece em si; distorções que confunde.' },
  { id: 'balanca', emoji: '⚖️', title: 'Balança da Decisão', group: 'ferramentas', ages: [13, 99], turn: false,
    goal: 'Explorar a ambivalência sobre uma mudança, pesando vantagens e desvantagens de mudar e de continuar.', how: 'Escreva o tema. Coloque cada item num dos quatro quadros, com peso de 1 a 5. A balança mostra para que lado pende.',
    observe: 'Itens de maior peso; ambivalência; falas de mudança que aparecem durante a conversa.' },
  { id: 'onda', emoji: '🌊', title: 'Surfando a Onda', group: 'ferramentas', ages: [12, 99], turn: false,
    goal: 'Mostrar na prática que vontades e emoções fortes sobem, chegam ao pico e passam, sem precisar agir sobre elas.', how: 'Escolha o que observar (vontade, raiva, ansiedade). Marque a intensidade de 0 a 10 a cada minuto, respirando devagar. O gráfico mostra a onda.',
    observe: 'Pico, tempo até baixar, estratégias usadas enquanto a onda passava.' },
  { id: 'crise', emoji: '🧰', title: 'Caixa de Ferramentas da Crise', group: 'ferramentas', ages: [12, 99], turn: false,
    goal: 'Montar um plano de segurança para momentos de crise.', how: 'Preencham as sete partes do plano, de cima para baixo. Use as sugestões como ponto de partida e, no fim, salve ou imprima o plano.',
    observe: 'Sinais de alerta; rede de apoio disponível; restrição de meios. Em risco, siga o protocolo de crise da clínica.' },
  { id: 'folhas', emoji: '🍃', title: 'Folhas no Rio', group: 'ferramentas', ages: [12, 99], turn: false,
    goal: 'Praticar a desfusão cognitiva: observar os pensamentos passarem, sem lutar contra eles.', how: 'Conduza a imaginação do rio. A cada pensamento, o paciente escreve e coloca numa folha, que desce o rio.',
    observe: 'Pensamentos que voltam; vontade de segurar ou empurrar as folhas; como o paciente se sente depois.' },
  { id: 'valores', emoji: '🧭', title: 'Classificação de Valores', group: 'ferramentas', ages: [13, 99], turn: false,
    goal: 'Descobrir os valores mais importantes e o quanto eles estão presentes na vida hoje.', how: 'Classifique 30 cartões em muito importante, importante ou pouco importante; escolha os 5 principais e dê uma nota de 0 a 10 para o quanto vive cada um.',
    observe: 'Distância entre valor e vida atual; valores que geram emoção ou conflito.' },
  { id: 'roda', emoji: '🎯', title: 'Roda da Vida', group: 'ferramentas', ages: [13, 99], turn: false,
    goal: 'Avaliar a satisfação com oito áreas da vida e definir metas.', how: 'Toque nos anéis para dar a nota de cada área hoje. Depois mude para “Minha meta” e marque aonde quer chegar.',
    observe: 'Áreas com nota baixa e grande distância da meta; compare o registro entre sessões.' },
  { id: 'escada', emoji: '🪜', title: 'Escada de Exposição', group: 'ferramentas', ages: [10, 99], turn: false,
    goal: 'Montar a hierarquia de exposição gradual para ansiedade, fobias e evitação.', how: 'Liste as situações evitadas com a nota de medo (0 a 100). A escada se ordena sozinha. Marque cada degrau enfrentado e quanto foi o medo na hora.',
    observe: 'Diferença entre o medo previsto e o vivido; comportamentos de segurança; ritmo de subida.' },
  { id: 'vinculos', emoji: '🗺️', title: 'Mapa de Vínculos', group: 'ferramentas', ages: [13, 99], turn: false,
    goal: 'Mapear a rede de apoio e a qualidade das relações (ecomapa).', how: 'Coloque pessoas, grupos e serviços em três distâncias (bem perto, perto, mais longe) e escolha o tipo de relação: apoio, neutra, ambivalente, conflito ou rompida.',
    observe: 'Fontes de apoio e de conflito; isolamento; quem falta no mapa.' },
  { id: 'desc', emoji: '💬', title: 'Ensaio de Conversa', group: 'ferramentas', ages: [13, 99], turn: false,
    goal: 'Preparar e ensaiar uma conversa difícil com a técnica DESC (descrever, expressar, especificar, consequências).', how: 'Monte o roteiro em quatro partes e marque a confiança. Ensaiem com troca de papéis e registre a confiança depois.',
    observe: 'Acusações ou generalizações no roteiro; postura e tom no ensaio; mudança na confiança.' },
  { id: 'desafio', emoji: '⏱️', title: 'Desafio das Perguntas', group: 'ferramentas', ages: [12, 99], turn: true,
    goal: 'Quebrar o gelo e abrir conversa com adolescentes e adultos, das perguntas leves às mais profundas.', how: 'Cada um sorteia e responde na sua vez. Vale trocar a pergunta. Nas opções, escolha só as leves ou as mais profundas.',
    observe: 'Temas evitados ou que geram mais conversa; abertura ao longo da partida.' },
  ...Decks.games(), // baralhos terapêuticos (conteudo/baralhos/*.md)
];
// catálogo para o navegador (com o nome do grupo)
export const catalog = () => GAMES.map((g) => { const f = sheetOf(g.id) || { cond: [] }; return { ...g, groupLabel: GROUPS[g.group], ...f, condL: f.cond.map((c) => [c, CONDICOES[c]]) }; });
export { CONDICOES };
export const byId = Object.fromEntries(GAMES.map((g) => [g.id, g]));

let ready = false;
async function ensure() {
  if (ready) return;
  await q(`CREATE TABLE IF NOT EXISTS play_logs (
    id INT AUTO_INCREMENT PRIMARY KEY, patient_id INT NOT NULL, appointment_id INT NULL, user_id INT NOT NULL,
    game VARCHAR(30) NOT NULL, mode VARCHAR(12) NOT NULL DEFAULT 'online', summary_enc TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (patient_id, created_at), INDEX (appointment_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  ready = true;
}
const dec = (r) => ({ ...r, summary: (() => { try { return decrypt(r.summary_enc); } catch { return ''; } })(), g: byId[r.game] || { title: r.game, emoji: '🎲' } });

export async function log({ patientId, apptId = null, userId, game, mode = 'online', summary }) {
  await ensure();
  if (!byId[game]) throw new Error('Jogo desconhecido.');
  const text = String(summary || '').replace(/\r/g, '').trim().slice(0, 4000);
  if (!text) throw new Error('Nada para registrar.');
  // o mesmo registro de novo em poucos minutos (clique duplo, tela montada duas vezes) não vira uma segunda linha
  const recent = await q('SELECT id, summary_enc FROM play_logs WHERE patient_id = ? AND user_id = ? AND game = ? AND created_at >= NOW() - INTERVAL 10 MINUTE ORDER BY id DESC LIMIT 5', [patientId, userId, game]).catch(() => []);
  for (const x of recent) { try { if (decrypt(x.summary_enc) === text) return x.id; } catch { /* segue */ } }
  const r = await q('INSERT INTO play_logs (patient_id, appointment_id, user_id, game, mode, summary_enc) VALUES (?, ?, ?, ?, ?, ?)',
    [patientId, apptId || null, userId, game, mode === 'presencial' ? 'presencial' : 'online', encrypt(text)]);
  return r.insertId;
}
// Registros de quem está vendo (o registro é do profissional que jogou)
export async function forSession(userId, patientId, apptId = null, limit = 12) {
  await ensure();
  const rows = apptId
    ? await q('SELECT * FROM play_logs WHERE user_id = ? AND patient_id = ? AND (appointment_id = ? OR DATE(created_at) = CURDATE()) ORDER BY id DESC LIMIT ?', [userId, patientId, apptId, limit])
    : await q('SELECT * FROM play_logs WHERE user_id = ? AND patient_id = ? AND DATE(created_at) = CURDATE() ORDER BY id DESC LIMIT ?', [userId, patientId, limit]);
  return rows.map(dec);
}
export async function history(userId, patientId, limit = 30) {
  await ensure();
  return (await q('SELECT * FROM play_logs WHERE user_id = ? AND patient_id = ? ORDER BY id DESC LIMIT ?', [userId, patientId, limit])).map(dec);
}
export async function remove(userId, id) { await ensure(); await q('DELETE FROM play_logs WHERE id = ? AND user_id = ?', [id, userId]); }
export const ownerOfAppt = (apptId) => one('SELECT a.id, a.patient_id, p.owner_id FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.id = ?', [apptId]);

// ---------- jogos com Meet ou Zoom: link só de jogo para a criança ----------
// A chamada acontece no Meet/Zoom; o jogo abre numa página da Mentez (/brincar/<token>). Sem canal direto entre os
// aparelhos, as jogadas passam pelo servidor: POST para enviar e SSE para receber (no banco, porque o sistema roda em
// vários processos), como a sinalização da teleconsulta.
function sigOf(id) { return crypto.createHmac('sha256', Tenancy.env('SESSION_SECRET') || 'dev').update(`brincar:${id}`).digest('base64url').slice(0, 16); }
export const tokenOf = (id) => `${id}.${sigOf(id)}`;
export function idOfToken(tok) {
  const m = /^(\d{1,10})\.([\w-]{16})$/.exec(String(tok || ''));
  if (!m) return null;
  return crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(sigOf(m[1]))) ? Number(m[1]) : null;
}
const base = () => (Tenancy.env('PUBLIC_URL') || 'https://sistema.lorrainymendes.com.br').replace(/\/+$/, '');
export const kidUrl = (id) => `${base()}/brincar/${tokenOf(id)}`;
// O link vale de 1 hora antes até 2 horas depois do fim da sessão
export function kidWindow(a) {
  const start = new Date(`${String(a.starts_at).replace(' ', 'T')}-03:00`).getTime();
  return { opensAt: start - 60 * 60e3, closesAt: start + ((Number(a.duration_min) || 50) + 120) * 60e3 };
}
let sigReady = false;
async function ensureSig() {
  if (sigReady) return;
  await q(`CREATE TABLE IF NOT EXISTS play_signals (id INT AUTO_INCREMENT PRIMARY KEY, appt_id INT NOT NULL, to_role VARCHAR(4) NOT NULL,
    msg MEDIUMTEXT NOT NULL, created BIGINT NOT NULL, INDEX (appt_id, to_role, id), INDEX (created)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  sigReady = true;
}
export async function send(id, fromRole, g) {
  await ensureSig();
  if (!g || typeof g !== 'object') return false;
  const msg = JSON.stringify({ g, from: fromRole });
  if (msg.length > 300e3) return false;
  await q('INSERT INTO play_signals (appt_id, to_role, msg, created) VALUES (?,?,?,?)', [id, fromRole === 'pro' ? 'pac' : 'pro', msg, Date.now()]);
  return true;
}
export async function relay(id, role, res) {
  await ensureSig();
  let lastId = Number((await one('SELECT COALESCE(MAX(id), 0) m FROM play_signals WHERE appt_id = ? AND to_role = ?', [id, role])).m);
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders?.();
  res.write('retry: 2000\n\n');
  if (Math.random() < 0.05) q('DELETE FROM play_signals WHERE created < ?', [Date.now() - 6 * 3600e3]).catch(() => {});
  let closed = false; let busy = false; let lastPing = Date.now();
  const loop = setInterval(async () => {
    if (closed || busy) return; busy = true;
    try {
      const rows = await q('SELECT id, msg FROM play_signals WHERE appt_id = ? AND to_role = ? AND id > ? ORDER BY id LIMIT 100', [id, role, lastId]);
      for (const m of rows) { lastId = Number(m.id); res.write(`data: ${m.msg}\n\n`); }
      if (Date.now() - lastPing > 20e3) { lastPing = Date.now(); res.write(': ping\n\n'); }
    } catch { /* tenta de novo */ } finally { busy = false; }
  }, 250);
  res.on('close', () => { closed = true; clearInterval(loop); });
}
