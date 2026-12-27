import { useParams, useNavigate } from 'react-router-dom'
import { DatabaseProvider } from '../../contexts/DatabaseContext.jsx'
import { useLibrary } from '../../contexts/LibraryContext.jsx'
import DatabaseView from './DatabaseView.jsx'

export default function DatabaseRoute() {
  const { libId, dbId } = useParams()
  const { databases }   = useLibrary()
  const navigate        = useNavigate()

  if (!databases.some(d => d.folderId === dbId || d.schema.id === dbId)) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 bg-fundo">
        <span className="text-4xl">📭</span>
        <p className="font-serif text-card">Esta estante não existe mais ou foi para a lixeira.</p>
        <button onClick={() => navigate(`/biblioteca/${libId}`)} className="btn-primario">← Voltar à biblioteca</button>
      </div>
    )
  }
  return (
    <DatabaseProvider key={dbId} databaseId={dbId}>
      <DatabaseView />
    </DatabaseProvider>
  )
}
