will create the project in nodejs backend and reactjs front end.
will have a basic UI using image and image 2 in the folder.
create a message API contract which will accept an input text and will deliver the output structure in the format UI wants to show.

# Pre requisitic commands.

Create the LLM call as a dedicated function create it for open AI model for now but I will replace the model on the fly. this should have a function to get the tools calls and if any general methods needs to be used.

# task 1 create a script for the catalog processor, to create a json called product_catalog.json

create a copy of the catalog.json with following criteria

store general information requested by the FE as separate dedicated key like name description, price....

add an extra key called search_key which should be an array of values, which can map the search key to some product this should be precise to hold the founders rules for that create a dedicated function called searchWithTrend this function will be used to create the search_key index at the first place and the same method needs to be used to process the user query to create the search key so that matching will become more accurate result.

# Task 2 create another script to compute the help center query and create a help_center.json

consider the precidency since client doesnt want to know about the older versions consider only the latest version. keep the url in each query since its very important from the founders perspective, add an unknown help request as well which will be used to guard rail anything which can't be served.

# task 3 create an API to serve the message result.

by pass the API through a middleware to figure out weather the query is help request or a product search or a unknown query.
for help request by pass the method to help_center.json and create a tool around it to pick which help is requested.
for product request by pass to product_catalog.json and create a tool around this to deliver the respective products add a pagination of 10 here, and dont forget to consider the no result as well.

# task 4 create a simple UI as shown in the image using react which needs to be compatibe with the /message API delivered from the APP.

add only a maximum of 3 history message. (make it configurable)
