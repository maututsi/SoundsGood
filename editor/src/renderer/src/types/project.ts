export type ProjectTone = 'blue' | 'violet' | 'cyan' | 'teal'

export type Project = {
  id: number
  name: string
  path: string
  date: string
  duration: string
  format: string
  size: string
  tags: string[]
  tone: ProjectTone
  favorite: boolean
  recent: boolean
}
