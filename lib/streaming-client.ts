/**
 * Client pour gérer le streaming multi-plateforme
 */
import { apiClient } from "./api-client"

export interface StreamDestination {
  platform: string
  stream_key: string
  name?: string
  server_url?: string
}

export interface StreamingPlatform {
  id: string
  name: string
  server_url: string
  instructions: string
}

export interface StreamStatus {
  platform: string
  stream_key: string
  name: string
  status: "ready" | "starting" | "live" | "stopped" | "error"
  start_time?: number
  frames_sent?: number
  error_message?: string
}

export interface StreamingSettings {
  video_bitrate: string
  audio_bitrate: string
  fps: number
  resolution: string
}

export interface StreamingStatus {
  is_streaming: boolean
  streams: StreamStatus[]
  input_source?: string
  settings: StreamingSettings
}

class StreamingClient {
  /**
   * Obtenir les plateformes de streaming supportées
   */
  async getSupportedPlatforms(): Promise<StreamingPlatform[]> {
    try {
      const response = await apiClient.get<{ success: boolean; platforms: StreamingPlatform[] }>(
        "/streaming/platforms"
      )
      return response.platforms
    } catch (error: any) {
      console.error("Erreur lors de la récupération des plateformes:", error)
      throw error
    }
  }

  /**
   * Ajouter une destination de streaming pour un meeting
   */
  async addStreamDestination(
    meetingId: string,
    destination: StreamDestination
  ): Promise<StreamStatus[]> {
    try {
      const response = await apiClient.post<{ success: boolean; streams: StreamStatus[] }>(
        `/meetings/${meetingId}/streams`,
        {
          platform: destination.platform,
          stream_key: destination.stream_key,
          server_url: destination.server_url,
          name: destination.name,
        }
      )
      return response.streams
    } catch (error: any) {
      console.error("Erreur lors de l'ajout de la destination:", error)
      throw error
    }
  }

  /**
   * Retirer une destination de streaming
   */
  async removeStreamDestination(meetingId: string, streamKey: string): Promise<StreamStatus[]> {
    try {
      const response = await apiClient.delete<{ success: boolean; streams: StreamStatus[] }>(
        `/meetings/${meetingId}/streams/${encodeURIComponent(streamKey)}`
      )
      return response.streams
    } catch (error: any) {
      console.error("Erreur lors de la suppression de la destination:", error)
      throw error
    }
  }

  /**
   * Obtenir la liste des destinations configurées
   */
  async getStreams(meetingId: string): Promise<StreamingStatus> {
    try {
      const response = await apiClient.get<{
        success: boolean
        streams: StreamStatus[]
        is_streaming: boolean
        input_source?: string
        settings: StreamingSettings
      }>(`/meetings/${meetingId}/streams`)
      return {
        is_streaming: response.is_streaming,
        streams: response.streams,
        input_source: response.input_source,
        settings: response.settings,
      }
    } catch (error: any) {
      console.error("Erreur lors de la récupération des streams:", error)
      throw error
    }
  }

  /**
   * Démarrer le streaming
   */
  async startStreaming(
    meetingId: string,
    inputSource: string,
    settings?: {
      video_bitrate?: string
      audio_bitrate?: string
      fps?: number
      width?: number
      height?: number
    }
  ): Promise<{ success: boolean; message: string; streams_started: number }> {
    try {
      const response = await apiClient.post<{
        success: boolean
        message: string
        streams_started: number
      }>(`/meetings/${meetingId}/streams/start`, {
        input_source: inputSource,
        ...settings,
      })
      return response
    } catch (error: any) {
      console.error("Erreur lors du démarrage du streaming:", error)
      throw error
    }
  }

  /**
   * Arrêter le streaming
   */
  async stopStreaming(meetingId: string): Promise<{ success: boolean; message: string }> {
    try {
      const response = await apiClient.post<{ success: boolean; message: string }>(
        `/meetings/${meetingId}/streams/stop`
      )
      return response
    } catch (error: any) {
      console.error("Erreur lors de l'arrêt du streaming:", error)
      throw error
    }
  }

  /**
   * Obtenir le statut du streaming
   */
  async getStreamingStatus(meetingId: string): Promise<StreamingStatus> {
    try {
      const response = await apiClient.get<{
        success: boolean
        is_streaming: boolean
        streams: StreamStatus[]
        input_source?: string
        settings: StreamingSettings
      }>(`/meetings/${meetingId}/streams/status`)
      return {
        is_streaming: response.is_streaming,
        streams: response.streams,
        input_source: response.input_source,
        settings: response.settings,
      }
    } catch (error: any) {
      console.error("Erreur lors de la récupération du statut:", error)
      throw error
    }
  }
}

export const streamingClient = new StreamingClient()
