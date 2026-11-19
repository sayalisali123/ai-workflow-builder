import { GraphQLClient } from "graphql-request"
import { nhost } from "./nhost"

const graphqlUrl = process.env.NEXT_PUBLIC_NHOST_GRAPHQL_URL!

export async function getGraphQLClient() {
  const session = nhost.getUserSession()

  if (!session?.accessToken) {
    throw new Error("No authenticated session found")
  }

  return new GraphQLClient(graphqlUrl, {
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
    },
  })
}