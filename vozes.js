/*
  Vozes dos filósofos (leitura em voz alta com as vozes do próprio browser, sem custos).
  Nenhuma é a voz real: são interpretações. "nota" diz o que se sabe (e de onde vem)
  sobre a maneira de falar de cada um; onde não há testemunhos, diz-se isso.
  tom: 0.5–1.5 (1 = normal) · ritmo: 0.7–1.3 (1 = normal) · pausa: ms entre frases · genero: m/f
*/
window.VOZES = {
  socrates:     { genero: 'm', tom: 0.80, ritmo: 0.93, pausa: 350, nota: 'Não há descrições fiáveis da voz de Sócrates. O ritmo pausado é uma escolha nossa: o de quem pergunta e espera pela resposta.' },
  platao:       { genero: 'm', tom: 0.95, ritmo: 0.90, pausa: 300, nota: 'Não há testemunhos sobre a voz de Platão. Tom solene, por escolha nossa.' },
  aristoteles:  { genero: 'm', tom: 0.92, ritmo: 1.05, nota: 'Diógenes Laércio conta que Aristóteles tinha um ligeiro defeito de fala, ciciava (Vidas dos Filósofos, V, 1). A voz do browser não o consegue imitar.' },
  epicuro:      { genero: 'm', tom: 1.00, ritmo: 0.92, pausa: 250, nota: 'Não há testemunhos sobre a voz de Epicuro. Tom calmo, por escolha nossa.' },
  agostinho:    { genero: 'm', tom: 0.95, ritmo: 1.00, nota: 'Foi professor de retórica antes da conversão (Confissões, IV, 2): fala de orador treinado.' },
  montaigne:    { genero: 'm', tom: 1.00, ritmo: 1.06, nota: 'Não há registos da voz. Ritmo de conversa, por escolha nossa.' },
  descartes:    { genero: 'm', tom: 1.02, ritmo: 1.00, nota: 'Não há testemunhos fiáveis sobre a voz de Descartes.' },
  espinosa:     { genero: 'm', tom: 0.96, ritmo: 0.90, pausa: 300, nota: 'Não há testemunhos fiáveis sobre a voz de Espinosa. Tom calmo, por escolha nossa.' },
  hume:         { genero: 'm', tom: 0.88, ritmo: 0.95, pausa: 200, nota: 'Não há registos da voz de Hume. Tom afável, por escolha nossa.' },
  kant:         { genero: 'm', tom: 1.06, ritmo: 1.04, nota: 'Os alunos descreviam as aulas de Kant como vivas e cheias de humor (Kuehn, Kant: A Biography, Cambridge University Press, 2001).', doi: '10.1017/cbo9781107050433' },
  hegel:        { genero: 'm', tom: 0.88, ritmo: 0.84, pausa: 800, nota: 'Os alunos contam que Hegel dava aulas de forma hesitante, a tossir e à procura das palavras (Pinkard, Hegel: A Biography, Cambridge University Press, 2000).' },
  schopenhauer: { genero: 'm', tom: 0.94, ritmo: 1.06, nota: 'Não há registos da voz de Schopenhauer. Ritmo rápido e cortante, por escolha nossa.' },
  kierkegaard:  { genero: 'm', tom: 1.10, ritmo: 1.05, nota: 'Não há registos da voz de Kierkegaard.' },
  nietzsche:    { genero: 'm', tom: 0.95, ritmo: 0.90, pausa: 450, nota: 'Quem o conheceu descreve-o como reservado e de fala baixa e cuidadosa (por exemplo, Lou Andreas-Salomé, Friedrich Nietzsche in seinen Werken, 1894).' },
  beauvoir:     { genero: 'f', tom: 1.05, ritmo: 1.15, nota: 'Há gravações da voz real: falava muito depressa. Esta é só uma aproximação.' },
  sartre:       { genero: 'm', tom: 0.96, ritmo: 1.10, nota: 'Há gravações da voz real. Esta é só uma aproximação.' },
  camus:        { genero: 'm', tom: 0.90, ritmo: 1.00, nota: 'Há gravações da voz real, por exemplo o discurso do Nobel (1957). Esta é só uma aproximação.' },
  arendt:       { genero: 'f', tom: 0.72, ritmo: 0.96, nota: 'Há gravações da voz real, por exemplo a entrevista com Günter Gaus (1964): voz grave, de fumadora. Esta é só uma aproximação.' },
  wittgenstein: { genero: 'm', tom: 1.00, ritmo: 0.92, pausa: 1000, nota: 'Norman Malcolm, seu aluno, descreve longos silêncios nas aulas, enquanto Wittgenstein pensava diante da turma (Ludwig Wittgenstein: A Memoir, Oxford University Press, 1958).' }
};
